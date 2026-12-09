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
