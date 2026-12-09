import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import http from "http";
import type { AddressInfo } from "net";
import { createApp } from "../app.js";
import { pool } from "../db.js";

let server: http.Server;
let base = "";

const post = (path: string, body: unknown) =>
  fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function cleanup() {
  await pool.query("DELETE FROM orders WHERE pickup_label LIKE 'TEST%'");
}

async function makeOrder(label: string): Promise<number> {
  const res = await post("/orders", {
    pickupLabel: label,
    dropoffLabel: "TEST drop",
    pickup: { lat: 30.74, lng: 76.78 },
    dropoff: { lat: 30.76, lng: 76.77 },
    deadline: new Date(Date.now() + 3600_000).toISOString(),
  });
  return (await res.json()).id;
}

beforeAll(async () => {
  server = http.createServer(createApp());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await cleanup();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

beforeEach(cleanup);

describe("assignment concurrency", () => {
  it("20 simultaneous requests for one driver: exactly one succeeds", async () => {
    const ids = await Promise.all(
      Array.from({ length: 20 }, (_, i) => makeOrder(`TEST driver-race ${i}`))
    );
    const responses = await Promise.all(
      ids.map((id) => post(`/orders/${id}/assign`, { driverId: 50 }))
    );
    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(19);

    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM orders WHERE driver_id = 50 AND status IN ('assigned','picked_up')"
    );
    expect(rows[0].n).toBe(1);
  });

  it("one order requested for 20 different drivers: exactly one succeeds", async () => {
    const id = await makeOrder("TEST order-race");
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        post(`/orders/${id}/assign`, { driverId: i + 1 })
      )
    );
    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(19);
  });
});
