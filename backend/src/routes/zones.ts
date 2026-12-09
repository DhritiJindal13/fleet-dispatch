import { Router } from "express";
import { pool } from "../db.js";

export const zonesRouter = Router();

zonesRouter.get("/", async (_req, res) => {
  const result = await pool.query(
    `SELECT id, name, ST_AsGeoJSON(geom)::json AS geometry FROM zones ORDER BY id`
  );
  res.json({
    type: "FeatureCollection",
    features: result.rows.map((z) => ({
      type: "Feature",
      properties: { id: z.id, name: z.name },
      geometry: z.geometry,
    })),
  });
});

zonesRouter.get("/stats", async (_req, res) => {
  const result = await pool.query(
    `SELECT z.id, z.name,
       (SELECT count(*) FROM drivers d
         WHERE d.last_geom IS NOT NULL AND ST_Contains(z.geom, d.last_geom))::int AS drivers,
       (SELECT count(*) FROM orders o
         WHERE o.status <> 'delivered' AND ST_Contains(z.geom, o.pickup_geom))::int AS orders
     FROM zones z ORDER BY z.id`
  );
  res.json(result.rows);
});
