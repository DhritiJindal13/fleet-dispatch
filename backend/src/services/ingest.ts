import { pool } from "../db.js";

export type Fix = {
  driverId: number;
  lat: number;
  lng: number;
  accuracy: number;
  ts: string;
};

const latest = new Map<number, Fix>();
let buffer: Fix[] = [];

export function recordFix(fix: Fix) {
  latest.set(fix.driverId, fix);
  buffer.push(fix);
}

export function latestFixes(): Fix[] {
  return [...latest.values()];
}

async function flush() {
  if (buffer.length === 0) return;
  const batch = buffer;
  buffer = [];

  const newest = new Map<number, Fix>();
  for (const f of batch) newest.set(f.driverId, f);
  const last = [...newest.values()];

  try {
    await pool.query(
      `INSERT INTO location_history (driver_id, ts, geom, accuracy_m)
       SELECT u.driver_id, u.ts, ST_SetSRID(ST_MakePoint(u.lng, u.lat), 4326), u.acc
       FROM unnest($1::int[], $2::timestamptz[], $3::float8[], $4::float8[], $5::real[])
         AS u(driver_id, ts, lng, lat, acc)
       JOIN drivers d ON d.id = u.driver_id`,
      [
        batch.map((f) => f.driverId),
        batch.map((f) => f.ts),
        batch.map((f) => f.lng),
        batch.map((f) => f.lat),
        batch.map((f) => f.accuracy),
      ]
    );
    await pool.query(
      `UPDATE drivers d
       SET last_geom = ST_SetSRID(ST_MakePoint(u.lng, u.lat), 4326), last_seen = u.ts
       FROM unnest($1::int[], $2::timestamptz[], $3::float8[], $4::float8[])
         AS u(driver_id, ts, lng, lat)
       WHERE d.id = u.driver_id`,
      [
        last.map((f) => f.driverId),
        last.map((f) => f.ts),
        last.map((f) => f.lng),
        last.map((f) => f.lat),
      ]
    );
  } catch (err) {
    console.error("flush failed", err);
  }
}

export function startFlusher() {
  setInterval(flush, 1000);
}
