import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "http";
import { recordFix, latestFixes } from "./services/ingest.js";

const clients = new Set<WebSocket>();
const humanBySocket = new Map<WebSocket, number>();

function humans() {
  return [...new Set(humanBySocket.values())];
}

export function broadcast(event: unknown, except?: WebSocket) {
  const message = JSON.stringify(event);
  for (const client of clients) {
    if (client !== except && client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

export function attachWs(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket) => {
    clients.add(socket);
    socket.send(JSON.stringify({ type: "snapshot", positions: latestFixes() }));
    socket.send(JSON.stringify({ type: "control", humans: humans() }));

    socket.on("close", () => {
      clients.delete(socket);
      if (humanBySocket.delete(socket)) {
        broadcast({ type: "control", humans: humans() });
      }
    });

    socket.on("message", (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg?.type === "takeover" && Number.isInteger(msg.driverId)) {
        humanBySocket.set(socket, msg.driverId);
        broadcast({ type: "control", humans: humans() });
        return;
      }
      if (msg?.type !== "gps") return;
      const valid =
        Number.isInteger(msg.driverId) &&
        Number.isFinite(msg.lat) && Math.abs(msg.lat) <= 90 &&
        Number.isFinite(msg.lng) && Math.abs(msg.lng) <= 180 &&
        Number.isFinite(msg.accuracy) &&
        !Number.isNaN(Date.parse(msg.ts));
      if (!valid) return;
      const fix = {
        driverId: msg.driverId,
        lat: msg.lat,
        lng: msg.lng,
        accuracy: msg.accuracy,
        ts: msg.ts,
      };
      recordFix(fix);
      broadcast({ type: "driver_position", ...fix }, socket);
    });
  });
}
