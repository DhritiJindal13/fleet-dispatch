import { Router } from "express";
import Groq from "groq-sdk";
import { pool, ORDER_COLS } from "../db.js";
import { assignOrder } from "../services/assign.js";
import { broadcast } from "../ws.js";

export const ordersRouter = Router();

ordersRouter.get("/", async (_req, res) => {
  const result = await pool.query(
    `SELECT ${ORDER_COLS} FROM orders ORDER BY id DESC LIMIT 200`
  );
  res.json(result.rows);
});

// Top 3 driver recommendations with Groq-generated explanations.
ordersRouter.get("/:id/recommendations", async (req, res) => {
  const orderId = Number(req.params.id);

  if (!Number.isInteger(orderId)) {
    return res.status(400).json({ error: "invalid_order_id" });
  }

  const orderResult = await pool.query(
    `SELECT id FROM orders WHERE id = $1 AND status = 'created'`,
    [orderId]
  );

  if (orderResult.rowCount === 0) {
    return res.status(404).json({ error: "order_not_available" });
  }

  // PostgreSQL/PostGIS calculates distances, estimated times and ranking.
  const result = await pool.query(
    `SELECT
       d.id,
       d.name,
       ROUND(
         (ST_DistanceSphere(d.last_geom, o.pickup_geom) / 1000)::numeric,
         2
       ) AS pickup_distance_km,
       ROUND((
         (
           ST_DistanceSphere(d.last_geom, o.pickup_geom) +
           ST_DistanceSphere(o.pickup_geom, o.dropoff_geom)
         ) / 1000.0 / 25.0 * 60.0 + 5
       )::numeric, 1) AS estimated_minutes,
       ROUND(
         (EXTRACT(EPOCH FROM (o.deadline - now())) / 60)::numeric,
         1
       ) AS minutes_remaining
     FROM drivers d
     CROSS JOIN orders o
     WHERE o.id = $1
       AND d.status = 'idle'
       AND d.last_geom IS NOT NULL
       AND d.last_seen > now() - interval '2 minutes'
       AND NOT EXISTS (
         SELECT 1 FROM orders active
         WHERE active.driver_id = d.id
           AND active.status IN ('assigned', 'picked_up')
       )
     ORDER BY
       (
         (
           ST_DistanceSphere(d.last_geom, o.pickup_geom) +
           ST_DistanceSphere(o.pickup_geom, o.dropoff_geom)
         ) / 1000.0 / 25.0 * 60.0 + 5
       ) <= EXTRACT(EPOCH FROM (o.deadline - now())) / 60.0 DESC,
       ST_DistanceSphere(d.last_geom, o.pickup_geom) ASC
     LIMIT 3`,
    [orderId]
  );

  const recommendations = result.rows.map((driver, index) => {
    const feasible =
      Number(driver.estimated_minutes) <=
      Number(driver.minutes_remaining);

    return {
      ...driver,
      rank: index + 1,
      feasible,
      reason: feasible
        ? `Estimated completion in ${driver.estimated_minutes} minutes, within the remaining deadline.`
        : `Estimated completion may exceed the remaining deadline.`,
    };
  });

  let aiPowered = false;

  if (process.env.GROQ_API_KEY && recommendations.length > 0) {
    try {
      const groq = new Groq({
        apiKey: process.env.GROQ_API_KEY,
      });

      const completion = await groq.chat.completions.create({
        model: "openai/gpt-oss-20b",
        temperature: 0.2,
        max_completion_tokens: 1500,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `
You are an AI fleet dispatch analyst.

Use ONLY the supplied driver data.
Do not invent driver experience, history, traffic, road conditions,
availability, distances, times or any other facts.
Do not change the driver ranking.
Do not recommend drivers outside the supplied list.
Explain each driver's suitability using only:
pickup distance, estimated completion time, remaining deadline,
and deadline feasibility.

Return valid JSON in this exact structure:
{
  "recommendations": [
    {
      "id": 1,
      "reason": "A concise explanation based only on supplied data."
    }
  ]
}

Include only supplied driver IDs.
            `,
          },
          {
            role: "user",
            content: JSON.stringify({
              orderId,
              candidates: recommendations,
            }),
          },
        ],
      });

      const content = completion.choices[0]?.message?.content;

      if (content) {
        const parsed = JSON.parse(content);
        const aiReasons = new Map<number, string>();

        if (Array.isArray(parsed.recommendations)) {
          for (const item of parsed.recommendations) {
            const id = Number(item.id);
            const validDriver = recommendations.some(
              (driver) => Number(driver.id) === id
            );

            if (
              Number.isInteger(id) &&
              validDriver &&
              typeof item.reason === "string" &&
              item.reason.trim().length > 0
            ) {
              aiReasons.set(id, item.reason.trim());
            }
          }
        }

        for (const driver of recommendations) {
          const aiReason = aiReasons.get(Number(driver.id));

          if (aiReason) {
            driver.reason = aiReason;
          }
        }

        aiPowered = aiReasons.size > 0;
      }

      if (!aiPowered) {
        console.warn("Groq returned no usable recommendation explanations.");
      }
    } catch (error) {
      console.error("Groq recommendation error:", error);
    }
  }

  res.json({
    orderId,
    recommendations,
    aiPowered,
    method: "PostGIS distance calculation at 25 km/h plus 5-minute handling buffer.",
    aiProvider: aiPowered ? "Groq" : null,
  });
});

// Create an order.
ordersRouter.post("/", async (req, res) => {
  const {
    pickupLabel,
    dropoffLabel,
    pickup,
    dropoff,
    deadline,
  } = req.body ?? {};

  const valid =
    pickupLabel &&
    dropoffLabel &&
    Number.isFinite(pickup?.lat) &&
    Number.isFinite(pickup?.lng) &&
    Number.isFinite(dropoff?.lat) &&
    Number.isFinite(dropoff?.lng) &&
    !Number.isNaN(Date.parse(deadline));

  if (!valid) {
    return res.status(400).json({ error: "invalid_order" });
  }

  const result = await pool.query(
    `INSERT INTO orders (
       pickup_label,
       dropoff_label,
       pickup_geom,
       dropoff_geom,
       deadline
     )
     VALUES (
       $1,
       $2,
       ST_SetSRID(ST_MakePoint($3, $4), 4326),
       ST_SetSRID(ST_MakePoint($5, $6), 4326),
       $7
     )
     RETURNING ${ORDER_COLS}`,
    [
      pickupLabel,
      dropoffLabel,
      pickup.lng,
      pickup.lat,
      dropoff.lng,
      dropoff.lat,
      deadline,
    ]
  );

  broadcast({ type: "order_created", order: result.rows[0] });
  res.status(201).json(result.rows[0]);
});

// Assign an order.
ordersRouter.post("/:id/assign", async (req, res) => {
  const orderId = Number(req.params.id);
  const driverId = Number(req.body?.driverId);

  if (!Number.isInteger(orderId) || !Number.isInteger(driverId)) {
    return res.status(400).json({ error: "invalid_ids" });
  }

  const result = await assignOrder(orderId, driverId);

  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }

  broadcast({ type: "order_updated", order: result.order });
  res.json(result.order);
});

// Shared order lifecycle handler.
function lifecycle(name: string, sql: string) {
  ordersRouter.post(`/:id/${name}`, async (req, res) => {
    const id = Number(req.params.id);
    const driverId = Number(req.body?.driverId);

    if (!Number.isInteger(id) || !Number.isInteger(driverId)) {
      return res.status(400).json({ error: "invalid_ids" });
    }

    const result = await pool.query(sql, [id, driverId]);

    if (result.rowCount === 0) {
      return res.status(409).json({ error: "invalid_transition" });
    }

    broadcast({ type: "order_updated", order: result.rows[0] });
    res.json(result.rows[0]);
  });
}

lifecycle(
  "accept",
  `UPDATE orders SET accepted_at = now()
   WHERE id = $1 AND driver_id = $2
     AND status = 'assigned' AND accepted_at IS NULL
   RETURNING ${ORDER_COLS}`
);

lifecycle(
  "reject",
  `UPDATE orders
   SET status = 'created', driver_id = NULL, assigned_at = NULL
   WHERE id = $1 AND driver_id = $2
     AND status = 'assigned' AND accepted_at IS NULL
   RETURNING ${ORDER_COLS}`
);

lifecycle(
  "pickup",
  `UPDATE orders SET status = 'picked_up', picked_up_at = now()
   WHERE id = $1 AND driver_id = $2
     AND status = 'assigned' AND accepted_at IS NOT NULL
   RETURNING ${ORDER_COLS}`
);

lifecycle(
  "deliver",
  `UPDATE orders SET status = 'delivered', delivered_at = now()
   WHERE id = $1 AND driver_id = $2 AND status = 'picked_up'
   RETURNING ${ORDER_COLS}`
);
