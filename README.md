# Live Fleet Dispatch Console

A real-time dispatch system. Simulated delivery drivers stream live GPS, dispatchers assign orders on a live map, and AI helps with decisions.

## Stack

- Backend: Node, Express, TypeScript, WebSockets (ws), PostgreSQL with PostGIS
- Web: React, Vite, TypeScript, MapLibre with OpenStreetMap
- Simulator: Node and TypeScript script
- AI: Groq free tier
- Everything runs on free and open-source tools

## Repo layout

- /web : dispatcher and driver apps
- /backend : API, WebSocket server, AI logic
- /simulator : driver simulator and scenario files
- /db/init : database schema and seed data
- docker-compose.yml : starts the database
- DECISIONS.md : key technical decisions

## Requirements

- Node 20 or higher
- Docker Desktop
- Free Groq API key

## Setup

- Copy the example environment file:
  - cp .env.example .env
- Add your Groq key to .env as GROQ_API_KEY
- Start the database:
  - docker compose up -d db
- Wait until the database shows healthy:
  - docker compose ps
- The schema and seed data load automatically on first start

## Apple Silicon note

- The compose file pins platform linux/amd64 for the database
- The official PostGIS image has no arm64 build
- On Intel and Linux machines this line is harmless

## Reset the database

- docker compose down -v
- docker compose up -d db

## Seed data

- 4 delivery zones in Chandigarh: North, South, East, West
- 50 drivers
- 3 sample orders

## Verify the database

- Zone and order counts:
  - docker compose exec db psql -U fleet -d fleet -c "SELECT z.name, count(o.id) FROM zones z LEFT JOIN orders o ON ST_Contains(z.geom, o.pickup_geom) GROUP BY z.name ORDER BY z.name;"
- Driver count, expected 50:
  - docker compose exec db psql -U fleet -d fleet -c "SELECT count(*) FROM drivers;"

## Verify the one-active-order rule

- Assign order 1 to driver 1, expected UPDATE 1:
  - docker compose exec db psql -U fleet -d fleet -c "UPDATE orders SET status='assigned', driver_id=1 WHERE id=1;"
- Assign order 2 to driver 1, expected an error about one_active_order_per_driver:
  - docker compose exec db psql -U fleet -d fleet -c "UPDATE orders SET status='assigned', driver_id=1 WHERE id=2;"
- Reset afterwards with the reset commands above

## Order lifecycle

- created, assigned, picked_up, delivered
- A driver can hold only one active order at a time
- Reject or a 30 second timeout returns the order to created

## Measured results

- Update latency: not measured yet
- Driver count before something breaks: not measured yet
- AI suggestions vs nearest driver rule: not measured yet
