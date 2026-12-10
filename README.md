# Live Fleet Dispatch Console

A real-time fleet dispatch system built to simulate delivery operations in Chandigarh. Drivers continuously share GPS locations, dispatchers monitor them on a live map, and the system helps recommend suitable drivers for incoming orders.

## Features

### Live Fleet Simulation
- Simulates 50 delivery drivers by default.
- Configurable driver count and simulation speed.
- GPS updates every second.
- Simulated network drops and inaccurate GPS readings.
- Road-based routing with cached routes.
- Deterministic scenarios for repeatable testing.

### Dispatcher Dashboard
- Live driver map.
- Delivery zones and driver/order counts.
- Create and assign delivery orders.
- Driver information and location history.
- Top three driver recommendations.

### Driver Application
- Mobile-friendly interface.
- Accept or reject assigned orders.
- Update order status through pickup and delivery.
- Manual driver takeover.
- Voice or typed incident reporting.

### AI-Assisted Operations
- Ops Copilot answers questions using live database information.
- Groq-powered driver recommendations.
- Nearest-driver baseline for comparison.
- Incident extraction for type, location and expected delay.
- Incident delays update affected orders.

## Technology Stack

| Component | Technologies |
|---|---|
| Backend | Node.js, Express, TypeScript |
| Real-time communication | WebSockets |
| Database | PostgreSQL, PostGIS |
| Frontend | React, Vite, TypeScript |
| Maps | MapLibre, OpenStreetMap |
| Simulator | Node.js, TypeScript |
| AI | Groq API |
| Routing | OSRM |

## System Architecture

The application is divided into four main parts: the web interface, backend services, database and driver simulator.

```mermaid
flowchart TB
    subgraph CLIENTS["Application Layer"]
        D["Dispatcher Dashboard"]
        M["Driver Application"]
    end

    subgraph SERVER["Backend Layer"]
        API["Express REST API"]
        WS["WebSocket Server"]
        AI["AI Recommendation Service"]
    end

    subgraph INFRA["Data and Simulation Layer"]
        DB[("PostgreSQL + PostGIS")]
        SIM["Driver Simulator"]
        ROUTE["OSRM Routing"]
    end

    D -->|"HTTP requests"| API
    M -->|"Driver actions"| API
    D <-->|"Live updates"| WS
    M <-->|"Live updates"| WS
    SIM -->|"GPS updates"| WS
    API --> DB
    WS --> DB
    API --> AI
    API --> ROUTE
    SIM --> ROUTE
```

### How the components work together

- **Web application:** Provides the dispatcher dashboard and driver interface.
- **Backend:** Handles API requests, order assignment, driver actions and real-time communication.
- **Database:** PostgreSQL with PostGIS stores orders, drivers, locations and location history.
- **Simulator:** Generates driver movement and sends GPS updates to the backend.
- **AI service:** Uses Groq to rank eligible drivers and provides a fallback when AI recommendations are unavailable.
- **Routing:** Uses OSRM for road-route information.

## Repository Structure

```text
fleet-dispatch/
│
├── backend/
│   ├── src/
│   │   ├── ai/                 # AI integration
│   │   ├── routes/             # REST API routes
│   │   ├── services/           # Assignment and business logic
│   │   ├── tests/              # Backend tests
│   │   ├── app.ts              # Express application setup
│   │   ├── db.ts               # Database connection
│   │   ├── index.ts            # Backend entry point
│   │   └── ws.ts               # WebSocket handling
│   ├── package.json
│   └── tsconfig.json
│
├── web/
│   ├── src/
│   │   ├── dispatcher/         # Dispatcher dashboard
│   │   ├── driver/             # Driver application
│   │   ├── lib/                # Shared frontend utilities
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── public/
│   └── package.json
│
├── simulator/
│   ├── src/
│   │   ├── benchmark.ts        # Recommendation benchmark
│   │   ├── driver.ts           # Driver simulation logic
│   │   ├── index.ts            # Simulator entry point
│   │   ├── routing.ts          # Route handling and caching
│   │   └── warm.ts             # Route-cache preparation
│   ├── scenarios/              # Driver and hub scenarios
│   ├── cache/                  # Cached road routes
│   └── benchmark-results.json
│
├── db/
│   └── init/
│       ├── 01-schema.sql       # Database schema
│       └── 02-seed.sql         # Initial data
│
├── docs/
│   └── screenshots/            # Application screenshots
│
├── docker-compose.yml
├── .env.example
├── README.md
├── DECISIONS.md
└── CONTEXT.md
```

### Main directories

| Directory | Responsibility |
|---|---|
| `backend/` | API, database access, WebSockets and AI services |
| `web/` | Dispatcher and driver interfaces |
| `simulator/` | GPS simulation, routing and benchmarking |
| `db/` | Database schema and seed data |
| `docs/` | Project documentation and screenshots |

## Getting Started

### Prerequisites
- Node.js 20 or higher
- Docker Desktop
- A free Groq API key

### 1. Clone the repository

\`\`\`bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd fleet-dispatch
\`\`\`

### 2. Configure environment variables

\`\`\`bash
cp .env.example .env
\`\`\`

Add your Groq key to `.env`:

\`\`\`env
GROQ_API_KEY=your_groq_api_key
\`\`\`

Do not commit your actual `.env` file.

### 3. Start the database

\`\`\`bash
docker compose up -d db
docker compose ps
\`\`\`

The schema and seed data load automatically on first database initialization.

### 4. Start the backend

In a separate terminal:

\`\`\`bash
cd backend
npm install
npm run dev
\`\`\`

### 5. Start the frontend

In another terminal:

\`\`\`bash
cd web
npm install
npm run dev
\`\`\`

### 6. Start the simulator

In another terminal:

\`\`\`bash
cd simulator
npm install
npm run start -- --drivers 50 --speed 10
\`\`\`

Open the local URL printed by the frontend development server.

## Seed Data

The initial database includes:
- 4 delivery zones in Chandigarh: North, South, East and West.
- 50 simulated drivers.
- 3 sample delivery orders.
- Geospatial indexes for location-based queries.

Verify the driver count:

\`\`\`bash
docker compose exec db psql -U fleet -d fleet -c "SELECT count(*) FROM drivers;"
\`\`\`

Verify the delivery zones:

\`\`\`bash
docker compose exec db psql -U fleet -d fleet -c "SELECT name FROM zones ORDER BY name;"
\`\`\`

## Order Lifecycle and Assignment

Orders follow this lifecycle:

\`\`\`text
Created → Assigned → Picked Up → Delivered
\`\`\`

Drivers can reject an assignment, returning the order to the created state. Unaccepted assignments also have a 30-second timeout.

A driver can have only one active order at a time. This is enforced at the database level using a partial unique index.

## Testing

The project includes concurrency tests for the assignment constraint.

| Test | Result |
|---|---|
| 20 simultaneous assignment requests for the same driver | 1 successful assignment |
| One order requested by 20 different drivers | 1 successful assignment |
| TypeScript compilation | Passed |
| Assignment concurrency tests | 2/2 passed |

Run backend checks:

\`\`\`bash
cd backend
npx tsc --noEmit
npm test
\`\`\`

## AI vs Nearest-Driver Benchmark

The project compares two driver-selection strategies:

1. **AI strategy:** Groq ranks eligible drivers using pickup distance, estimated completion time and deadline feasibility.
2. **Nearest-driver strategy:** Uses a distance-based baseline.

The benchmark created 30 orders and requested recommendations from both strategies for the same orders.

### Results

| Metric | AI strategy | Nearest-driver strategy |
|---|---:|---:|
| Orders evaluated | 30 | 30 |
| Successful AI rankings | 12 | N/A |
| AI fallback responses | 18 | N/A |
| Average top-driver pickup distance | 0.36 km | 0.32 km |
| Average estimated completion time | 14.49 min | 14.39 min |

The top recommended driver was different between the two strategies in 23 of the 30 comparisons. This count includes fallback responses and should not be treated as 23 successful AI decisions.

The benchmark shows that the AI strategy did not achieve a lower average pickup distance or estimated completion time in this run. It also had 18 fallback responses, so the results should be interpreted with that limitation in mind.

**Important:** This benchmark compares recommendation decisions, not completed deliveries. It does not measure on-time delivery rate or actual total distance driven. Driver GPS positions may also change while the simulator is running.

The full results are available in `simulator/benchmark-results.json`.

Run the benchmark:

```bash
cd simulator
npx tsx src/benchmark.ts
```

The report is saved to `simulator/benchmark-results.json`.

## Screenshots

Add application screenshots to `docs/screenshots/` and use the following filenames.

### Dispatcher Dashboard

![Dispatcher Dashboard](docs/screenshots/dispatcher-dashboard.png)

### Driver Application

![Driver Application](docs/screenshots/driver-app.png)

### AI Driver Recommendations

![AI Recommendations](docs/screenshots/ai-recommendations.png)

### Ops Copilot

![Ops Copilot](docs/screenshots/ops-copilot.png)

### Incident Reporting

![Incident Reporting](docs/screenshots/incident-reporting.png)

## Technical Decisions

Important implementation decisions and trade-offs are documented in [DECISIONS.md](DECISIONS.md).

These include:
- WebSockets for real-time communication.
- PostGIS for geospatial queries.
- Database-level active-order constraints.
- Cached OSRM routes.
- Deterministic driver simulation.
- Location-history persistence.

## Current Scope and Limitations

- AI recommendations depend on Groq API availability.
- The simulator uses predefined Chandigarh hubs.
- Public OSRM routing is subject to availability and rate limits during route-cache warming.
- The current benchmark compares recommendations, not completed delivery outcomes.
- Voice recognition depends on browser support; typed incident reporting is available as a fallback.

## Future Improvements

Potential extensions:
- Offline driver operation and queued updates.
- Reconnection replay for missed events.
- Larger-scale load testing.
- More advanced delivery-performance benchmarking.

## License

Developed as an engineering assignment.
