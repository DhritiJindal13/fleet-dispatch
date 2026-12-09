import http from "http";
import { createApp } from "./app.js";
import { attachWs } from "./ws.js";
import { startFlusher } from "./services/ingest.js";

const server = http.createServer(createApp());
attachWs(server);
startFlusher();

const port = Number(process.env.PORT ?? 4000);
server.listen(port, () => console.log(`backend on :${port}`));
