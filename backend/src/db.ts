import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ path: "../.env" });

export const pool = new pg.Pool({
  connectionString:
    process.env.DATABASE_URL ?? "postgres://fleet:fleet@localhost:5432/fleet",
  max: 30,
});

export const ORDER_COLS = `id, pickup_label, dropoff_label, status, driver_id, deadline,
  delay_minutes, created_at, assigned_at, accepted_at, picked_up_at, delivered_at,
  ST_Y(pickup_geom) AS pickup_lat, ST_X(pickup_geom) AS pickup_lng,
  ST_Y(dropoff_geom) AS dropoff_lat, ST_X(dropoff_geom) AS dropoff_lng`;
