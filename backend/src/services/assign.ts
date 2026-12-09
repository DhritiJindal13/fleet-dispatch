import { pool, ORDER_COLS } from "../db.js";

type AssignResult =
  | { ok: true; order: Record<string, unknown> }
  | { ok: false; status: number; error: string };

export async function assignOrder(
  orderId: number,
  driverId: number
): Promise<AssignResult> {
  try {
    const result = await pool.query(
      `UPDATE orders
       SET status = 'assigned', driver_id = $2, assigned_at = now()
       WHERE id = $1 AND status = 'created'
       RETURNING ${ORDER_COLS}`,
      [orderId, driverId]
    );
    if (result.rowCount === 0) {
      return { ok: false, status: 409, error: "order_not_available" };
    }
    return { ok: true, order: result.rows[0] };
  } catch (err: any) {
    if (err.code === "23505") {
      return { ok: false, status: 409, error: "driver_busy" };
    }
    if (err.code === "23503") {
      return { ok: false, status: 404, error: "driver_not_found" };
    }
    throw err;
  }
}
