import { pool, ORDER_COLS } from "../db.js";
import { broadcast } from "../ws.js";

export function startTimeoutSweeper() {
  setInterval(async () => {
    try {
      const result = await pool.query(
        `UPDATE orders SET status = 'created', driver_id = NULL, assigned_at = NULL
         WHERE status = 'assigned' AND accepted_at IS NULL
           AND assigned_at < now() - interval '30 seconds'
         RETURNING ${ORDER_COLS}`
      );
      for (const order of result.rows) broadcast({ type: "order_updated", order });
    } catch (err) {
      console.error("timeout sweep failed", err);
    }
  }, 2000);
}
