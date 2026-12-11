import { Router } from "express";
import Groq from "groq-sdk";
import { pool, ORDER_COLS } from "../db.js";

export const copilotRouter = Router();

copilotRouter.post("/ask", async (req, res) => {
  const question = String(req.body?.question ?? "").trim();

  if (!question || question.length > 500) {
    return res.status(400).json({
      error: "question_required",
      message: "Enter a question of up to 500 characters.",
    });
  }

  if (!process.env.GROQ_API_KEY) {
    return res.status(503).json({ error: "copilot_not_configured" });
  }

  try {
    const [timeResult, summaryResult, driversResult, ordersResult, zonesResult] =
      await Promise.all([
        pool.query(`SELECT now() AS as_of`),

        pool.query(`
          SELECT
            (SELECT count(*)::int FROM drivers) AS total_drivers,
            (SELECT count(*)::int FROM drivers WHERE status = 'idle') AS idle_drivers,
            (SELECT count(*)::int FROM drivers WHERE status = 'busy') AS busy_drivers,
            (SELECT count(*)::int FROM drivers WHERE status = 'offline') AS offline_drivers,
            (SELECT count(*)::int FROM orders) AS total_orders,
            (SELECT count(*)::int FROM orders WHERE status = 'created') AS created_orders,
            (SELECT count(*)::int FROM orders WHERE status = 'assigned') AS assigned_orders,
            (SELECT count(*)::int FROM orders WHERE status = 'picked_up') AS picked_up_orders,
            (SELECT count(*)::int FROM orders WHERE status = 'delivered') AS delivered_orders
        `),

        pool.query(`
          SELECT
            d.id,
            d.name,
            d.status,
            d.last_seen,
            ST_Y(d.last_geom) AS lat,
            ST_X(d.last_geom) AS lng,
            (
              SELECT z.name
              FROM zones z
              WHERE d.last_geom IS NOT NULL
                AND ST_Contains(z.geom, d.last_geom)
              LIMIT 1
            ) AS zone
          FROM drivers d
          ORDER BY d.id
        `),

        pool.query(`
          SELECT ${ORDER_COLS}
          FROM orders
          WHERE status <> 'delivered'
          ORDER BY id DESC
          LIMIT 30
        `),

        pool.query(`
          SELECT z.id, z.name,
            (
              SELECT count(*)::int
              FROM drivers d
              WHERE d.last_geom IS NOT NULL
                AND ST_Contains(z.geom, d.last_geom)
            ) AS drivers,
            (
              SELECT count(*)::int
              FROM orders o
              WHERE o.status <> 'delivered'
                AND ST_Contains(z.geom, o.pickup_geom)
            ) AS orders
          FROM zones z
          ORDER BY z.id
        `),
      ]);

    // Keep the AI context compact while retaining live operational facts.
    const snapshot = {
      asOf: timeResult.rows[0].as_of,
      summary: summaryResult.rows[0],
      drivers: driversResult.rows.map((d: any) => ({
        id: d.id,
        name: d.name,
        status: d.status,
        zone: d.zone,
        last_seen: d.last_seen,
        lat: d.lat,
        lng: d.lng,
      })),
      activeOrders: ordersResult.rows,
      zones: zonesResult.rows,
      note: "Summary counts cover all records. Detailed active orders are limited to the latest 30 non-delivered orders.",
    };

    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

    const completion = await groq.chat.completions.create({
      model: "openai/gpt-oss-20b",
      temperature: 0.1,
      max_completion_tokens: 700,
      messages: [
        {
          role: "system",
          content: `You are the Ops Copilot for a live fleet dispatch system.
Answer using ONLY the supplied database snapshot.
Never invent drivers, orders, locations, statuses, distances, times, causes or events.
Do not claim to know traffic, road conditions or driver intentions.
If information is missing, say so clearly.
Distinguish database facts from estimates.
Use exact IDs and names from the snapshot.
Summary counts cover all records; detailed active orders include at most the latest 30 non-delivered orders.
Zone driver counts include drivers with a recorded location, regardless of status.
Zone order counts are based on pickup locations of non-delivered orders.
A driver's zone is based on their latest GPS location. A null zone means no matching defined zone.
Keep answers concise and useful to a dispatcher.`,
        },
        {
          role: "user",
          content: `Dispatcher question: ${question}\n\nLive database snapshot:\n${JSON.stringify(snapshot)}`,
        },
      ],
    });

    const answer = completion.choices[0]?.message?.content?.trim();

    if (!answer) {
      return res.status(502).json({ error: "empty_copilot_response" });
    }

    return res.json({
      question,
      answer,
      dataAsOf: snapshot.asOf,
      aiProvider: "Groq",
    });
  } catch (error) {
    console.error("Ops Copilot error:", error);
    return res.status(500).json({ error: "copilot_request_failed" });
  }
});
