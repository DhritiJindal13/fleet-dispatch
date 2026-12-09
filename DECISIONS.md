# Key Decisions

## 1. WebSockets for real-time updates

- Options: MQTT with a broker, WebSockets, Server-Sent Events
- Chosen: WebSockets in the same Node process
- Why: browsers support them natively and no extra broker is needed
- Trade-off: one process is enough for about 50 drivers, but scaling to many servers would need a message layer such as Redis or MQTT

## 2. One active order per driver, enforced by the database

- Options: in-process lock, row locks with SELECT FOR UPDATE, database unique index
- Chosen: a partial unique index on orders(driver_id) for assigned and picked_up orders
- Why: the database itself refuses a second active order, so two dispatchers cannot both succeed, even across several backend instances
- Trade-off: the backend must turn the database error into an HTTP 409 response, and a driver cannot hold two orders at once

## 3. PostGIS geometry columns with spatial indexes

- Options: plain latitude and longitude numbers, geography type, geometry type
- Chosen: geometry with SRID 4326 and GiST indexes
- Why: zone checks and nearest-driver lookups become single indexed queries
- Trade-off: raw distances are in degrees, so I cast to geography when I need meters

## 4. Real roads from OSRM with cached routes

- Options: straight lines, a local OSRM server, the public OSRM server
- Chosen: the public OSRM server, with every route saved to a file in the repo
- Why: drivers follow real roads, and after the first run scenarios replay the same way offline
- Trade-off: the public server is rate limited, and the first run needs internet

## 5. Order states

- States: created, assigned, picked_up, delivered
- Accepting an assignment sets a timestamp and does not add a state
- Why: fewer states means fewer invalid transitions
- Trade-off: an assigned order that is not yet accepted looks the same as an accepted one in the status field

## 6. Taking over a driver

- Chosen: the driver tab acts as the chosen driver for accept, reject, status updates and voice notes
- The simulator keeps moving that driver along the route
- Why: it keeps movement deterministic and the driver app simple
- Trade-off: the driver tab does not control the driver's position

## 7. Docker on Apple Silicon

- The compose file pins platform linux/amd64 for the database
- Why: the official PostGIS image has no arm64 build
- Trade-off: slower startup on M1 and M2 Macs because of emulation

## 8. Scope cuts

- No login system, the driver is chosen from the URL
- No ORM, raw SQL keeps the PostGIS queries visible
- Phase 3 is not built: offline queueing, reconnect replay and the scale test
- Why: limited build time, and Phases 1 and 2 are the required ones

## 9. GPS ingestion and storage

- Latest position is kept in memory and broadcast to dispatchers immediately
- History is written to PostGIS in one batch insert per second
- Why: 50 drivers means 50 writes a second, and one batch is much cheaper than 50 separate inserts
- Why: the map never waits for the database
- Trade-off: up to one second of history can be lost if the backend crashes
- Fixes from drivers that are not in the drivers table are ignored by the insert

## 10. Deterministic simulator

- Each driver has its own seeded random generator
- Position, dropouts and noise depend only on the tick number, not on the clock
- The same scenario file therefore plays out the same way every time
- Drivers travel between 10 fixed hubs along cached real road routes
- Trade-off: drivers do not go to arbitrary places in the city
