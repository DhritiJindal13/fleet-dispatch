import { Router } from "express";
import { pool, ORDER_COLS } from "../db.js";

export const driversRouter = Router();

driversRouter.get("/", async (_req, res) => {
  const result = await pool.query(
    `SELECT id, name, status, last_seen,
            ST_Y(last_geom) AS lat, ST_X(last_geom) AS lng
     FROM drivers ORDER BY id`
  );
  res.json(result.rows);
});

driversRouter.get("/:id/history", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid_id" });
  const minutes = Math.min(Math.floor(Number(req.query.minutes ?? 30)) || 30, 180);

  const trail = await pool.query(
    `SELECT ST_X(geom) AS lng, ST_Y(geom) AS lat
     FROM location_history
     WHERE driver_id = $1 AND ts > now() - make_interval(mins => $2::int)
     ORDER BY ts`,
    [id, minutes]
  );
  const pos = await pool.query(
    `SELECT ST_X(last_geom) AS lng, ST_Y(last_geom) AS lat
     FROM drivers WHERE id = $1 AND last_geom IS NOT NULL`,
    [id]
  );
  const active = await pool.query(
    `SELECT ${ORDER_COLS} FROM orders
     WHERE driver_id = $1 AND status IN ('assigned','picked_up') LIMIT 1`,
    [id]
  );
  res.json({
    trail: trail.rows.map((r) => [r.lng, r.lat]),
    position: pos.rows[0] ?? null,
    activeOrder: active.rows[0] ?? null,
  });
});
