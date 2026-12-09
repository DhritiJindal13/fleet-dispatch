import express from "express";
const app = express();
app.get("/health", (_req, res) => res.json({ ok: true }));
app.listen(4000, () => console.log("backend on :4000"));
