import { Router } from "express";
import { pool, ORDER_COLS } from "../db.js";
import { assignOrder } from "../services/assign.js";
import { broadcast } from "../ws.js";

export const ordersRouter = Router();

ordersRouter.get("/", async (_req, res) => {
  const result = await pool.query(`SELECT ${ORDER_COLS} FROM orders ORDER BY id`);
  res.json(result.rows);
});

ordersRouter.post("/", async (req, res) => {
  const { pickupLabel, dropoffLabel, pickup, dropoff, deadline } = req.body ?? {};
  const valid =
    pickupLabel && dropoffLabel &&
    Number.isFinite(pickup?.lat) && Number.isFinite(pickup?.lng) &&
    Number.isFinite(dropoff?.lat) && Number.isFinite(dropoff?.lng) &&
    !Number.isNaN(Date.parse(deadline));
  if (!valid) return res.status(400).json({ error: "invalid_order" });

  const result = await pool.query(
    `INSERT INTO orders (pickup_label, dropoff_label, pickup_geom, dropoff_geom, deadline)
     VALUES ($1, $2,
       ST_SetSRID(ST_MakePoint($3, $4), 4326),
       ST_SetSRID(ST_MakePoint($5, $6), 4326),
       $7)
     RETURNING ${ORDER_COLS}`,
    [pickupLabel, dropoffLabel, pickup.lng, pickup.lat, dropoff.lng, dropoff.lat, deadline]
  );
  broadcast({ type: "order_created", order: result.rows[0] });
  res.status(201).json(result.rows[0]);
});

ordersRouter.post("/:id/assign", async (req, res) => {
  const orderId = Number(req.params.id);
  const driverId = Number(req.body?.driverId);
  if (!Number.isInteger(orderId) || !Number.isInteger(driverId)) {
    return res.status(400).json({ error: "invalid_ids" });
  }
  const result = await assignOrder(orderId, driverId);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  broadcast({ type: "order_updated", order: result.order });
  res.json(result.order);
});
