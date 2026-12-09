CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE zones (
  id   SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  geom geometry(Polygon, 4326) NOT NULL
);
CREATE INDEX zones_geom_idx ON zones USING GIST (geom);

CREATE TABLE drivers (
  id        INT PRIMARY KEY,
  name      TEXT NOT NULL,
  status    TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','busy','offline')),
  last_geom geometry(Point, 4326),
  last_seen TIMESTAMPTZ
);

CREATE TABLE orders (
  id            SERIAL PRIMARY KEY,
  pickup_label  TEXT NOT NULL,
  dropoff_label TEXT NOT NULL,
  pickup_geom   geometry(Point, 4326) NOT NULL,
  dropoff_geom  geometry(Point, 4326) NOT NULL,
  status        TEXT NOT NULL DEFAULT 'created'
                CHECK (status IN ('created','assigned','picked_up','delivered')),
  driver_id     INT REFERENCES drivers(id),
  deadline      TIMESTAMPTZ NOT NULL,
  delay_minutes INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  assigned_at   TIMESTAMPTZ,
  accepted_at   TIMESTAMPTZ,
  picked_up_at  TIMESTAMPTZ,
  delivered_at  TIMESTAMPTZ,
  CHECK ((status = 'created') = (driver_id IS NULL))
);
CREATE INDEX orders_pickup_idx  ON orders USING GIST (pickup_geom);
CREATE INDEX orders_status_idx  ON orders (status);

-- THE concurrency guarantee: at most one active order per driver.
CREATE UNIQUE INDEX one_active_order_per_driver
  ON orders (driver_id) WHERE status IN ('assigned','picked_up');

CREATE TABLE location_history (
  id         BIGSERIAL PRIMARY KEY,
  driver_id  INT NOT NULL REFERENCES drivers(id),
  ts         TIMESTAMPTZ NOT NULL,
  geom       geometry(Point, 4326) NOT NULL,
  accuracy_m REAL
);
CREATE INDEX loc_driver_ts_idx ON location_history (driver_id, ts DESC);

CREATE TABLE incidents (
  id            SERIAL PRIMARY KEY,
  driver_id     INT NOT NULL REFERENCES drivers(id),
  order_id      INT REFERENCES orders(id),
  raw_text      TEXT NOT NULL,
  type          TEXT NOT NULL,
  location_text TEXT,
  delay_minutes INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
