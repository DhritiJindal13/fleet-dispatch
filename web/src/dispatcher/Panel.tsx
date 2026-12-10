import { useState } from "react";
import { API } from "../lib/config";
import { HUBS } from "../lib/hubs";

const box = {
  background: "white",
  borderRadius: 8,
  boxShadow: "0 1px 6px rgba(0,0,0,.25)",
  padding: "10px 12px",
  fontSize: 13,
  lineHeight: 1.5,
  flexShrink: 0,
} as const;

const btn = {
  padding: "3px 10px",
  border: "1px solid #d1d5db",
  borderRadius: 6,
  background: "#f9fafb",
  cursor: "pointer",
  fontSize: 13,
} as const;

const json = { "content-type": "application/json" };

function CreateOrder({ onChanged }: { onChanged: () => void }) {
  const [pickup, setPickup] = useState(0);
  const [dropoff, setDropoff] = useState(1);
  const [minutes, setMinutes] = useState(30);
  const [msg, setMsg] = useState("");

  async function submit() {
    if (pickup === dropoff) {
      setMsg("Pickup and dropoff must differ");
      return;
    }

    try {
      const p = HUBS[pickup];
      const d = HUBS[dropoff];

      const res = await fetch(`${API}/orders`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({
          pickupLabel: p.name,
          dropoffLabel: d.name,
          pickup: { lat: p.lat, lng: p.lng },
          dropoff: { lat: d.lat, lng: d.lng },
          deadline: new Date(Date.now() + minutes * 60000).toISOString(),
        }),
      });

      setMsg(res.ok ? "Order created" : "Could not create order");

      if (res.ok) onChanged();
    } catch {
      setMsg("Could not connect to server");
    }
  }

  return (
    <div style={box}>
      <div><b>Create order</b></div>

      <div>
        Pickup{" "}
        <select value={pickup} onChange={(e) => setPickup(Number(e.target.value))}>
          {HUBS.map((h, i) => (
            <option key={h.name} value={i}>{h.name}</option>
          ))}
        </select>
      </div>

      <div>
        Dropoff{" "}
        <select value={dropoff} onChange={(e) => setDropoff(Number(e.target.value))}>
          {HUBS.map((h, i) => (
            <option key={h.name} value={i}>{h.name}</option>
          ))}
        </select>
      </div>

      <div>
        Deadline in{" "}
        <input
          type="number"
          min={1}
          value={minutes}
          style={{ width: 55 }}
          onChange={(e) => setMinutes(Number(e.target.value))}
        />{" "}
        minutes
      </div>

      <div style={{ marginTop: 6 }}>
        <button style={btn} onClick={submit}>Create</button>{" "}
        <span style={{ color: "#6b7280" }}>{msg}</span>
      </div>
    </div>
  );
}

function OpsCopilot() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [dataAsOf, setDataAsOf] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function ask() {
    if (!question.trim() || loading) return;

    setLoading(true);
    setError("");
    setAnswer("");

    try {
      const res = await fetch(`${API}/copilot/ask`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({ question: question.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || data.error || "Copilot request failed");
      }

      setAnswer(data.answer);
      setDataAsOf(data.dataAsOf);
    } catch (err: any) {
      setError(err.message || "Could not connect to Ops Copilot");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={box}>
      <div><b>Ops Copilot</b></div>
      <div style={{ color: "#6b7280", marginBottom: 6 }}>
        Ask questions about live drivers, orders, deadlines and zones.
      </div>

      <textarea
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="e.g. Which orders are overdue?"
        rows={3}
        maxLength={500}
        style={{
          width: "100%",
          boxSizing: "border-box",
          padding: 7,
          border: "1px solid #d1d5db",
          borderRadius: 6,
          resize: "vertical",
          font: "inherit",
        }}
      />

      <button
        style={{ ...btn, marginTop: 6 }}
        onClick={ask}
        disabled={loading || !question.trim()}
      >
        {loading ? "Analysing live data..." : "Ask Copilot"}
      </button>

      {error && (
        <div style={{ color: "#b91c1c", marginTop: 8 }}>
          {error}
        </div>
      )}

      {answer && (
        <div
          style={{
            marginTop: 10,
            padding: 8,
            background: "#f9fafb",
            borderRadius: 6,
            whiteSpace: "pre-wrap",
            overflowWrap: "anywhere",
          }}
        >
          <b>Copilot response</b>
          <div style={{ marginTop: 6 }}>{answer}</div>
          <div style={{ color: "#6b7280", fontSize: 11, marginTop: 8 }}>
            Data snapshot: {new Date(dataAsOf).toLocaleString()}
          </div>
        </div>
      )}
    </div>
  );
}


function OrderRow({ order, freeDrivers, onChanged, onSelect }: any) {
  const [driverId, setDriverId] = useState("");
  const [msg, setMsg] = useState("");
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);

  async function assign(id: number) {
    try {
      const res = await fetch(`${API}/orders/${order.id}/assign`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({ driverId: id }),
      });

      if (res.ok) {
        setMsg("");
        setRecommendations([]);
      } else {
        const data = await res.json().catch(() => ({}));
        setMsg(data.error ?? "Assignment failed");
      }

      onChanged();
    } catch {
      setMsg("Could not connect to server");
    }
  }

  async function getRecommendations() {
    setLoadingRecs(true);
    setMsg("");

    try {
      const res = await fetch(`${API}/orders/${order.id}/recommendations`);
      const data = await res.json();

      if (!res.ok) {
        setMsg(data.error ?? "Could not get recommendations");
      } else {
        setRecommendations(data.recommendations ?? []);
        if (!data.recommendations?.length) {
          setMsg("No eligible drivers found");
        }
      }
    } catch {
      setMsg("Could not connect to recommendation service");
    } finally {
      setLoadingRecs(false);
    }
  }

  const minsLeft = Math.round(
    (Date.parse(order.deadline) - Date.now()) / 60000
  );

  const waiting = order.status === "assigned" && !order.accepted_at;

  return (
    <div style={{ borderTop: "1px solid #e5e7eb", padding: "6px 0" }}>
      <div>
        <b>#{order.id}</b> {order.pickup_label} to {order.dropoff_label}
      </div>

      <div style={{ color: "#6b7280" }}>
        {waiting ? "assigned, waiting for driver" : order.status}
        {order.driver_id && (
          <>
            {" "}(
            <span
              style={{ textDecoration: "underline", cursor: "pointer" }}
              onClick={() => onSelect(order.driver_id)}
            >
              driver {order.driver_id}
            </span>
            )
          </>
        )}
        , {minsLeft} min to deadline
      </div>

      {order.status === "created" && (
        <div style={{ marginTop: 4 }}>
          <select
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
          >
            <option value="">Select driver</option>
            {freeDrivers.map((d: any) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>{" "}

          <button
            style={btn}
            onClick={() => {
              if (!driverId) {
                setMsg("Pick a driver");
                return;
              }
              assign(Number(driverId));
            }}
          >
            Assign
          </button>

          <div style={{ marginTop: 6 }}>
            <button
              style={btn}
              onClick={getRecommendations}
              disabled={loadingRecs}
            >
              {loadingRecs ? "Finding drivers..." : "Recommend top 3 drivers"}
            </button>
          </div>

          {recommendations.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <b>Recommended drivers</b>

              {recommendations.map((d: any) => (
                <div
                  key={d.id}
                  style={{
                    borderTop: "1px solid #e5e7eb",
                    padding: "6px 0",
                    marginTop: 4,
                  }}
                >
                  <b>#{d.rank} {d.name}</b>
                  <div>{d.pickup_distance_km} km from pickup</div>
                  <div>Estimated completion: {d.estimated_minutes} min</div>
                  <div>Time remaining: {d.minutes_remaining} min</div>

                  <div style={{ color: d.feasible ? "#15803d" : "#b91c1c" }}>
                    {d.feasible ? "Within deadline" : "May miss deadline"}
                  </div>

                  <div style={{ color: "#6b7280" }}>{d.reason}</div>

                  <button
                    style={btn}
                    onClick={() => assign(Number(d.id))}
                  >
                    Assign this driver
                  </button>
                </div>
              ))}
            </div>
          )}

          <div style={{ color: "#b91c1c" }}>{msg}</div>
        </div>
      )}
    </div>
  );
}

export default function Panel(props: any) {
  const {
    connected,
    latency,
    driverCount,
    zoneStats,
    orders,
    drivers,
    selected,
    detail,
    onSelect,
    onChanged,
  } = props;

  const busy = new Set(
    orders
      .filter((o: any) => o.status === "assigned" || o.status === "picked_up")
      .map((o: any) => o.driver_id)
  );

  const freeDrivers = drivers.filter((d: any) => !busy.has(d.id));

  return (
    <div
      style={{
        position: "absolute",
        top: 12,
        left: 12,
        bottom: 12,
        width: 330,
        overflowY: "auto",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={box}>
        <div><b>Dispatcher</b></div>
        <div>{connected ? "Connected" : "Disconnected"}</div>
        <div>Drivers on map: {driverCount}</div>
        <div>
          Avg update latency: {latency === null ? "n/a" : `${latency} ms`}
        </div>
      </div>

      <div style={box}>
        <b>Select Driver</b>
        <div style={{ marginTop: 5 }}>
          <select
            value={selected ?? ""}
            onChange={(e) =>
              onSelect(e.target.value === "" ? null : Number(e.target.value))
            }
            style={{ width: "100%", padding: 6, borderRadius: 5 }}
          >
            <option value="">Choose a driver</option>
            {drivers.map((d: any) => (
              <option key={d.id} value={d.id}>
                {d.name || `Driver ${d.id}`}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div style={box}>
        <div><b>Zones</b></div>
        {zoneStats.map((z: any) => (
          <div key={z.id}>
            {z.name}: {z.drivers} drivers, {z.orders} open orders
          </div>
        ))}
      </div>

      {selected !== null && (
        <div style={box}>
          <div>
            <b>Driver {selected}</b>{" "}
            <button style={btn} onClick={() => onSelect(null)}>Close</button>
          </div>

          <div>Trail points, last 30 minutes: {detail?.trail?.length ?? 0}</div>

          <div>
            {detail?.activeOrder
              ? `Active order #${detail.activeOrder.id} (${detail.activeOrder.status})`
              : "No active order"}
          </div>

          <div style={{ color: "#6b7280" }}>
            Blue line is the last 30 minutes. Orange dashed line is the planned stops.
          </div>
        </div>
      )}

      <CreateOrder onChanged={onChanged} />
       <OpsCopilot />
      <div style={box}>
        <div>
          <b>Orders</b> (red = new, amber = assigned, purple = picked up)
        </div>

        {orders.slice(0, 15).map((o: any) => (
          <OrderRow
            key={o.id}
            order={o}
            freeDrivers={freeDrivers}
            onChanged={onChanged}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}
