# CONTEXT: Live Fleet Dispatch Console (BuildableLabs take-home)

## Deadline
Fri Dec 11, 2026, 2:30 pm IST. Phases 1 and 2 required; Phase 3 skipped.

## Spec summary
- Simulator: 50 drivers (configurable), real roads in one city (Chandigarh), GPS every 1s with drops and noisy readings, speed-up (10x), deterministic scenario files.
- Dispatcher web: live map, zones, create orders with deadlines, assign, click driver for route and 30-min trail, per-zone counts.
- Driver web: take over a simulated driver, accept/reject within 30s, picked_up → delivered, voice note (typed fallback).
- Backend: WebSocket ingestion and broadcast, PostGIS, location history. Map update < 2s. Two dispatchers can't both assign the same driver.
- AI: ops copilot (answers only from real data), top-3 driver suggestions with reasons, voice note → incident → ETAs update, AI vs nearest-driver comparison on a 30+ order scenario.
- Testable: `docker compose up` with seed data; simulator commands (normal, ai-vs-rule, scale); test with 20 simultaneous assigns, exactly 1 succeeds.
- Deliverables: repo (/web /backend /simulator), README (setup, tests, measured results), DECISIONS.md, prompt-sharing link, demo video <= 5 min.

## Stack
Node + Express + TypeScript (ESM), ws, pg (raw SQL), Postgres + PostGIS (Docker), React + Vite + TS, MapLibre + OSM, Groq free tier, OSRM public server (cached routes).

## Conventions
- Raw SQL, no ORM. Order states: created → assigned → picked_up → delivered.
- Concurrency via partial unique index on orders(driver_id) for active statuses.
- No auth; driver chosen via /driver/:id.

## Status
- [x] Repo scaffolded (backend, simulator, web)
- [ ] docker-compose + PostGIS schema + seed

## Next tasks
1. docker-compose + schema + seed
2. Backend: WS + order assign endpoint + concurrency test
3. Simulator
4. Dispatcher map
5. Driver app
6. AI features
7. Experiment, README, DECISIONS, video
