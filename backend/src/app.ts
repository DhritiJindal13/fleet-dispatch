import express from "express";
import cors from "cors";
import { ordersRouter } from "./routes/orders.js";
import { driversRouter } from "./routes/drivers.js";
import { zonesRouter } from "./routes/zones.js";
import { copilotRouter } from "./routes/copilot.js";
import { incidentsRouter } from "./routes/incidents.js";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get("/health", (_req, res) => res.json({ ok: true }));

  app.use("/orders", ordersRouter);
  app.use("/drivers", driversRouter);
  app.use("/zones", zonesRouter);
  app.use("/copilot", copilotRouter);
  app.use("/incidents", incidentsRouter);

  return app;
}