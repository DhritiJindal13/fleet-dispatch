import http from "http";
import { createApp } from "./app.js";
import { attachWs } from "./ws.js";

const server = http.createServer(createApp());
attachWs(server);

const port = Number(process.env.PORT ?? 4000);
server.listen(port, () => console.log(`backend on :${port}`));
