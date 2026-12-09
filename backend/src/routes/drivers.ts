import { Router } from "express";
import { pool } from "../db.js";

export const driversRouter = Router();

driversRouter.get("/", async (_req, res) => {
  const result = await pool.query(
    `SELECT id, name, status, last_seen,
            ST_Y(last_geom) AS lat, ST_X(last_geom) AS lng
     FROM drivers ORDER BY id`
  );
  res.json(result.rows);
});
