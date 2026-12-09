INSERT INTO zones (name, geom) VALUES
  ('North Zone', ST_MakeEnvelope(76.71, 30.750, 76.85, 30.800, 4326)),
  ('West Zone',  ST_MakeEnvelope(76.71, 30.715, 76.78, 30.750, 4326)),
  ('East Zone',  ST_MakeEnvelope(76.78, 30.715, 76.85, 30.750, 4326)),
  ('South Zone', ST_MakeEnvelope(76.71, 30.670, 76.85, 30.715, 4326));

INSERT INTO drivers (id, name)
SELECT g, 'Driver ' || g FROM generate_series(1, 50) g;

INSERT INTO orders (pickup_label, dropoff_label, pickup_geom, dropoff_geom, deadline) VALUES
  ('Sector 17 Plaza', 'PGI',
   ST_SetSRID(ST_MakePoint(76.7827, 30.7398), 4326), ST_SetSRID(ST_MakePoint(76.7760, 30.7650), 4326),
   now() + interval '30 minutes'),
  ('Sector 35', 'Elante Mall',
   ST_SetSRID(ST_MakePoint(76.7585, 30.7240), 4326), ST_SetSRID(ST_MakePoint(76.8013, 30.7056), 4326),
   now() + interval '45 minutes'),
  ('Sector 22', 'Sukhna Lake',
   ST_SetSRID(ST_MakePoint(76.7720, 30.7333), 4326), ST_SetSRID(ST_MakePoint(76.8188, 30.7421), 4326),
   now() + interval '40 minutes');
