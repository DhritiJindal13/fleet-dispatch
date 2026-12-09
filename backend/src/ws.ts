import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "http";

const clients = new Set<WebSocket>();

export function attachWs(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket) => {
    clients.add(socket);
    socket.on("close", () => clients.delete(socket));
    socket.send(JSON.stringify({ type: "hello" }));
  });
}

export function broadcast(event: unknown) {
  const message = JSON.stringify(event);
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) client.send(message);
  }
}
