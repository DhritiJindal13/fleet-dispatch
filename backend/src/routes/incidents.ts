import { Router } from "express";
import Groq from "groq-sdk";
import { pool, ORDER_COLS } from "../db.js";
import { broadcast } from "../ws.js";

export const incidentsRouter = Router();

incidentsRouter.post("/", async (req, res) => {
  const driverId = Number(req.body?.driverId);
  const transcript = String(req.body?.transcript ?? "").trim();

  if (
    !Number.isInteger(driverId) ||
    driverId <= 0 ||
    !transcript ||
    transcript.length > 2000
  ) {
    return res.status(400).json({ error: "invalid_incident_input" });
  }

  if (!process.env.GROQ_API_KEY) {
    return res.status(503).json({ error: "incident_ai_not_configured" });
  }

  try {
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

    const completion = await groq.chat.completions.create({
      model: "openai/gpt-oss-20b",
      temperature: 0,
      max_completion_tokens: 400,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `
Extract a structured fleet incident from the driver's report.
Use only information explicitly stated in the report.
Do not invent causes, locations or delays.
If no delay duration is stated, use 0.
Return JSON exactly in this structure:
{
  "type": "traffic | vehicle_issue | road_closure | weather | other",
  "location": "location mentioned, or null",
  "delay_minutes": 0
}
delay_minutes must be an integer from 0 to 240.
          `,
        },
        { role: "user", content: transcript },
      ],
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      return res.status(502).json({ error: "incident_extraction_failed" });
    }

    const extracted = JSON.parse(content);
    const allowedTypes = [
      "traffic",
      "vehicle_issue",
      "road_closure",
      "weather",
      "other",
    ];

    const incidentType = allowedTypes.includes(extracted.type)
      ? extracted.type
      : "other";

    const location =
      typeof extracted.location === "string"
        ? extracted.location.slice(0, 200)
        : null;

    const delayMinutes = Number.isInteger(extracted.delay_minutes)
      ? Math.max(0, Math.min(240, extracted.delay_minutes))
      : 0;

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const driverResult = await client.query(
        "SELECT id FROM drivers WHERE id = $1",
        [driverId]
      );

      if (driverResult.rowCount === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "driver_not_found" });
      }

      const activeResult = await client.query(
        `SELECT id FROM orders
         WHERE driver_id = $1
           AND status IN ('assigned', 'picked_up')
         ORDER BY id DESC
         LIMIT 1`,
        [driverId]
      );

      const orderId = activeResult.rows[0]?.id ?? null;

      const incidentResult = await client.query(
        `INSERT INTO incidents
           (driver_id, order_id, raw_text, type, location_text, delay_minutes)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [driverId, orderId, transcript, incidentType, location, delayMinutes]
      );

      let updatedOrder = null;

      if (orderId !== null && delayMinutes > 0) {
        const updateResult = await client.query(
          `UPDATE orders
           SET delay_minutes = delay_minutes + $2
           WHERE id = $1
           RETURNING ${ORDER_COLS}`,
          [orderId, delayMinutes]
        );

        updatedOrder = updateResult.rows[0] ?? null;
      }

      await client.query("COMMIT");

      if (updatedOrder) {
        broadcast({ type: "order_updated", order: updatedOrder });
      }

      return res.status(201).json({
        incident: incidentResult.rows[0],
        affectedOrder: updatedOrder,
        message: updatedOrder
          ? "Incident saved and affected order delay updated."
          : "Incident saved. No active order with an explicit delay was found.",
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Incident reporting error:", error);
    return res.status(500).json({ error: "incident_reporting_failed" });
  }
});
