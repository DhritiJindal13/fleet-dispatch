import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "http";
import { recordFix, latestFixes } from "./services/ingest.js";

const clients = new Set<WebSocket>();

export function attachWs(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket) => {
    clients.add(socket);
    socket.send(JSON.stringify({ type: "snapshot", positions: latestFixes() }));
    socket.on("close", () => clients.delete(socket));
    socket.on("message", (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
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

export function broadcast(event: unknown, except?: WebSocket) {
  const message = JSON.stringify(event);
  for (const client of clients) {
    if (client !== except && client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}
