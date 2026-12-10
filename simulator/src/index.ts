import fs from "fs";
import WebSocket from "ws";
import { SimDriver, haversine } from "./driver.js";
import type { Control } from "./driver.js";
import type { Hub } from "./routing.js";

function arg(name: string, fallback: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const scenario = JSON.parse(
  fs.readFileSync(arg("scenario", "scenarios/normal.json"), "utf8")
);
const hubs: Hub[] = JSON.parse(fs.readFileSync("scenarios/hubs.json", "utf8"));
const count = Number(arg("drivers", String(scenario.drivers)));
const speedup = Number(arg("speed", "1"));
const url = arg("backend", "ws://localhost:4000/ws");
const api = arg("api", "http://localhost:4000");

const drivers = Array.from({ length: count }, (_, i) => new SimDriver(i + 1, scenario.seed, hubs));
const byId = new Map(drivers.map((d) => [d.id, d]));
const statusOf = new Map<number, string>();
let humans = new Set<number>();
let socket: WebSocket | null = null;
let sent = 0;
let dropped = 0;

async function post(path: string, driverId: number) {
  try {
    await fetch(api + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ driverId }),
    });
  } catch {
    return;
  }
}

const ctl: Control = {
  isHuman: (id) => humans.has(id),
  orderStatus: (id) => statusOf.get(id),
  call: (action, orderId, driverId) => {
    void post(`/orders/${orderId}/${action}`, driverId);
  },
};

function nearestHub(lat: number, lng: number) {
  let best = -1;
  let bestDist = 300;
  hubs.forEach((h, i) => {
    const d = haversine([lng, lat], [h.lng, h.lat]);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

function handleOrder(o: any) {
  statusOf.set(o.id, o.status);

  for (const d of drivers) {
    const t = d.task;
    if (!t || t.orderId !== o.id) continue;
    if (o.status === "created" || o.driver_id !== d.id) d.clearTask();
    else if (o.status === "delivered" && t.phase !== "at_dropoff") d.clearTask();
    else if (o.status === "picked_up" && t.phase === "to_pickup") t.phase = "to_dropoff";
  }

  if (o.status !== "assigned" && o.status !== "picked_up") return;
  const d = byId.get(o.driver_id);
  if (!d || d.task) return;

  const pickup = nearestHub(o.pickup_lat, o.pickup_lng);
  const dropoff = nearestHub(o.dropoff_lat, o.dropoff_lng);
  if (pickup < 0 || dropoff < 0 || pickup === dropoff) return;

  d.assign({
    orderId: o.id,
    pickup,
    dropoff,
    phase: o.status === "picked_up" ? "to_dropoff" : "to_pickup",
  });

  if (o.status === "assigned" && !o.accepted_at && !humans.has(d.id)) {
    const delay = 1000 + ((o.id * 7919) % 2000);
    setTimeout(() => void post(`/orders/${o.id}/accept`, d.id), delay);
  }
}

async function sync() {
  try {
    const orders: any[] = await (await fetch(api + "/orders")).json();
    for (const o of orders) handleOrder(o);
  } catch {
    return;
  }
}

function connect() {
  const s = new WebSocket(url);
  s.on("open", () => {
    socket = s;
    console.log("connected to backend");
    void sync();
  });
  s.on("message", (raw) => {
    let msg: any;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (msg.type === "control") humans = new Set<number>(msg.humans);
    else if (msg.type === "order_created" || msg.type === "order_updated") handleOrder(msg.order);
  });
  s.on("close", () => {
    if (socket === s) socket = null;
    setTimeout(connect, 1000);
  });
  s.on("error", () => {});
}

function tick() {
  const ts = new Date().toISOString();
  for (const d of drivers) {
    const fix = d.step(speedup, ctl);
    if (!fix) {
      dropped++;
      continue;
    }
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "gps", ...fix, ts }));
      sent++;
    }
  }
}

console.log(`simulating ${count} drivers at ${speedup}x, scenario ${scenario.name}`);
connect();
setInterval(tick, 1000);
setInterval(() => void sync(), 5000);
setInterval(() => {
  const busy = drivers.filter((d) => d.task).length;
  console.log(`sent ${sent}, dropped ${dropped}, drivers with orders ${busy}, human ${humans.size}`);
}, 5000);
