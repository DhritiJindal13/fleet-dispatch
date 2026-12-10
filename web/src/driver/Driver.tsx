import { useEffect, useState } from "react";
import { API, WS_URL } from "../lib/config";

const json = { "content-type": "application/json" };

const bigBtn = {
  padding: "14px 18px",
  fontSize: 17,
  borderRadius: 10,
  border: "none",
  color: "white",
  cursor: "pointer",
  marginRight: 10,
} as const;

export default function Driver({ id }: { id: number }) {
  const [order, setOrder] = useState<any>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());

  async function load() {
    try {
      const all: any[] = await (await fetch(`${API}/orders`)).json();
      setOrder(
        all.find(
          (o) => o.driver_id === id && (o.status === "assigned" || o.status === "picked_up")
        ) ?? null
      );
    } catch {
      return;
    }
  }

  useEffect(() => {
    load();
    const poll = window.setInterval(load, 2000);
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    const ws = new WebSocket(WS_URL);
    ws.onopen = () => ws.send(JSON.stringify({ type: "takeover", driverId: id }));
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === "order_updated" || msg.type === "order_created") load();
    };
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      ws.close();
    };
  }, [id]);

  async function act(action: string) {
    setError("");
    const res = await fetch(`${API}/orders/${order.id}/${action}`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ driverId: id }),
    });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "failed");
    load();
  }

  const waiting = order && order.status === "assigned" && !order.accepted_at;
  const secondsLeft = waiting
    ? Math.max(0, Math.round((Date.parse(order.assigned_at) + 30000 - now) / 1000))
    : 0;

  return (
    <div style={{ maxWidth: 420, margin: "0 auto", padding: 20 }}>
      <h2>Driver {id}</h2>
      {!order && <p>No active order. Waiting for an assignment.</p>}
      {order && (
        <div>
          <p>
            <b>Order #{order.id}</b><br />
            Pickup: {order.pickup_label}<br />
            Dropoff: {order.dropoff_label}<br />
            Deadline: {new Date(order.deadline).toLocaleTimeString()}<br />
            Status: {waiting ? "waiting for your answer" : order.status}
          </p>
          {waiting && (
            <div>
              <p>Respond within {secondsLeft} seconds</p>
              <button style={{ ...bigBtn, background: "#16a34a" }} onClick={() => act("accept")}>Accept</button>
              <button style={{ ...bigBtn, background: "#dc2626" }} onClick={() => act("reject")}>Reject</button>
            </div>
          )}
          {order.status === "assigned" && order.accepted_at && (
            <button style={{ ...bigBtn, background: "#2563eb" }} onClick={() => act("pickup")}>Mark picked up</button>
          )}
          {order.status === "picked_up" && (
            <button style={{ ...bigBtn, background: "#7c3aed" }} onClick={() => act("deliver")}>Mark delivered</button>
          )}
        </div>
      )}
      {error && <p style={{ color: "#b91c1c" }}>{error}</p>}
    </div>
  );
}
