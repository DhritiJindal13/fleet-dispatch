import fs from "fs";
import WebSocket from "ws";
import { SimDriver } from "./driver.js";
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

const drivers = Array.from({ length: count }, (_, i) => new SimDriver(i + 1, scenario.seed, hubs));
const socket = new WebSocket(url);
let sent = 0;
let dropped = 0;

function tick() {
  const ts = new Date().toISOString();
  for (const d of drivers) {
    const fix = d.step(speedup);
    if (!fix) {
      dropped++;
      continue;
    }
    socket.send(JSON.stringify({ type: "gps", ...fix, ts }));
    sent++;
  }
}

socket.on("open", () => {
  console.log(`simulating ${count} drivers at ${speedup}x, scenario ${scenario.name}`);
  setInterval(tick, 1000);
  setInterval(() => console.log(`sent ${sent}, dropped ${dropped}`), 5000);
});
socket.on("close", () => {
  console.error("backend connection closed");
  process.exit(1);
});
socket.on("error", (e) => {
  console.error("socket error:", e.message);
  process.exit(1);
});
