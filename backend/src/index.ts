import http from "http";
import { createApp } from "./app.js";
import { attachWs } from "./ws.js";
import { startFlusher } from "./services/ingest.js";
import { startTimeoutSweeper } from "./services/timeouts.js";

const server = http.createServer(createApp());
attachWs(server);
startFlusher();
startTimeoutSweeper();

const port = Number(process.env.PORT ?? 4000);
server.listen(port, () => console.log(`backend on :${port}`));
