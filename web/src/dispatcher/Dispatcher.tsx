import { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { API, WS_URL } from "../lib/config";
import Panel from "./Panel";

type Fix = { driverId: number; lat: number; lng: number; accuracy: number; ts: string };
type Track = {
  fromLng: number; fromLat: number;
  toLng: number; toLat: number;
  start: number; accuracy: number; lastRx: number;
};

const MOVE_MS = 1000;
const STALE_MS = 5000;

function current(t: Track, now: number): [number, number] {
  const k = Math.min(1, (now - t.start) / MOVE_MS);
  return [t.fromLng + (t.toLng - t.fromLng) * k, t.fromLat + (t.toLat - t.fromLat) * k];
}

const emptyFC = { type: "FeatureCollection" as const, features: [] as any[] };

function lineFC(coords: [number, number][]) {
  return {
    type: "FeatureCollection" as const,
    features:
      coords.length > 1
        ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: coords } }]
        : [],
  };
}

export default function Dispatcher() {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [connected, setConnected] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const [driverCount, setDriverCount] = useState(0);
  const [orders, setOrders] = useState<any[]>([]);
  const [zoneStats, setZoneStats] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<any>(null);

  const refresh = useCallback(async () => {
    try {
      const [o, z] = await Promise.all([
        fetch(`${API}/orders`).then((r) => r.json()),
        fetch(`${API}/zones/stats`).then((r) => r.json()),
      ]);
      setOrders(o);
      setZoneStats(z);
    } catch {
      return;
    }
  }, []);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    fetch(`${API}/drivers`).then((r) => r.json()).then(setDrivers).catch(() => {});
    refresh();
    const id = window.setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    const tracks = new Map<number, Track>();
    const latencies: number[] = [];
    const zoneMarkers: maplibregl.Marker[] = [];
    let raf = 0;
    let ws: WebSocket | null = null;
    let retry: number | undefined;
    let closed = false;

    const map = new maplibregl.Map({
      container: mapEl.current!,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
      center: [76.78, 30.735],
      maxZoom: 18,
      zoom: 12,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.on("error", (e) => console.error("MAP ERROR", e.error));

    function onFix(f: Fix) {
      const now = performance.now();
      const t = tracks.get(f.driverId);
      const from = t ? current(t, now) : [f.lng, f.lat];
      tracks.set(f.driverId, {
        fromLng: from[0], fromLat: from[1],
        toLng: f.lng, toLat: f.lat,
        start: now, accuracy: f.accuracy, lastRx: now,
      });
    }

    function connect() {
      ws = new WebSocket(WS_URL);
      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (!closed) retry = window.setTimeout(connect, 1000);
      };
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === "snapshot") {
          for (const f of msg.positions as Fix[]) onFix(f);
        } else if (msg.type === "driver_position") {
          latencies.push(Date.now() - Date.parse(msg.ts));
          if (latencies.length > 200) latencies.shift();
          onFix(msg as Fix);
        } else if (msg.type === "order_created" || msg.type === "order_updated") {
          refreshRef.current();
        }
      };
    }

    map.on("load", async () => {
      map.addSource("drivers", { type: "geojson", data: emptyFC });
      map.addLayer({
        id: "drivers",
        type: "circle",
        source: "drivers",
        paint: {
          "circle-radius": 7,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
          "circle-color": [
            "case",
            ["get", "stale"], "#9ca3af",
            ["get", "bad"], "#f59e0b",
            "#2563eb",
          ],
        },
      });

      const zones = await (await fetch(`${API}/zones`)).json();
      map.addSource("zones", { type: "geojson", data: zones });
      map.addLayer({
        id: "zones-fill", type: "fill", source: "zones",
        paint: { "fill-color": "#10b981", "fill-opacity": 0.07 },
      }, "drivers");
      map.addLayer({
        id: "zones-line", type: "line", source: "zones",
        paint: { "line-color": "#047857", "line-width": 2, "line-dasharray": [3, 2] },
      }, "drivers");

      map.addSource("trail", { type: "geojson", data: emptyFC });
      map.addSource("plan", { type: "geojson", data: emptyFC });
      map.addSource("orders", { type: "geojson", data: emptyFC });
      map.addLayer({
        id: "trail-line", type: "line", source: "trail",
        paint: { "line-color": "#1d4ed8", "line-width": 3, "line-opacity": 0.8 },
      }, "drivers");
      map.addLayer({
        id: "plan-line", type: "line", source: "plan",
        paint: { "line-color": "#ea580c", "line-width": 3, "line-dasharray": [2, 2] },
      }, "drivers");
      map.addLayer({
        id: "orders", type: "circle", source: "orders",
        paint: {
          "circle-radius": 8,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
          "circle-color": ["match", ["get", "status"], "created", "#dc2626", "assigned", "#f59e0b", "#7c3aed"],
        },
      }, "drivers");
      map.addLayer({
        id: "drivers-selected", type: "circle", source: "drivers",
        filter: ["==", ["get", "id"], -1],
        paint: {
          "circle-radius": 13,
          "circle-color": "rgba(0,0,0,0)",
          "circle-stroke-width": 3,
          "circle-stroke-color": "#ea580c",
        },
      });

      map.on("click", "drivers", (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (id !== undefined) setSelected(Number(id));
      });
      map.on("mouseenter", "drivers", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "drivers", () => (map.getCanvas().style.cursor = ""));

      for (const z of zones.features) {
        const ring: [number, number][] = z.geometry.coordinates[0];
        const lngs = ring.map((p) => p[0]);
        const lats = ring.map((p) => p[1]);
        const el = document.createElement("div");
        el.textContent = z.properties.name;
        el.style.cssText =
          "font:600 12px system-ui;color:#065f46;background:rgba(255,255,255,.85);padding:2px 6px;border-radius:4px;pointer-events:none;";
        zoneMarkers.push(
          new maplibregl.Marker({ element: el })
            .setLngLat([
              (Math.min(...lngs) + Math.max(...lngs)) / 2,
              (Math.min(...lats) + Math.max(...lats)) / 2,
            ])
            .addTo(map)
        );
      }

      const frame = () => {
        const now = performance.now();
        const features = [];
        for (const [id, t] of tracks) {
          features.push({
            type: "Feature" as const,
            properties: { id, stale: now - t.lastRx > STALE_MS, bad: t.accuracy > 50 },
            geometry: { type: "Point" as const, coordinates: current(t, now) },
          });
        }
        (map.getSource("drivers") as maplibregl.GeoJSONSource).setData({
          type: "FeatureCollection",
          features,
        });
        raf = requestAnimationFrame(frame);
      };
      frame();
      setMapReady(true);
    });

    connect();

    const stats = window.setInterval(() => {
      setDriverCount(tracks.size);
      if (latencies.length) {
        setLatency(Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length));
      }
    }, 1000);

    return () => {
      closed = true;
      clearTimeout(retry);
      clearInterval(stats);
      cancelAnimationFrame(raf);
      ws?.close();
      zoneMarkers.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const src = map.getSource("orders") as maplibregl.GeoJSONSource;
    src.setData({
      type: "FeatureCollection",
      features: orders
        .filter((o) => o.status !== "delivered")
        .map((o) => ({
          type: "Feature" as const,
          properties: { id: o.id, status: o.status },
          geometry: { type: "Point" as const, coordinates: [o.pickup_lng, o.pickup_lat] },
        })),
    });
  }, [orders, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const trailSrc = map.getSource("trail") as maplibregl.GeoJSONSource;
    const planSrc = map.getSource("plan") as maplibregl.GeoJSONSource;
    map.setFilter("drivers-selected", ["==", ["get", "id"], selected ?? -1]);

    if (selected === null) {
      trailSrc.setData(emptyFC);
      planSrc.setData(emptyFC);
      setDetail(null);
      return;
    }

    let stop = false;
    const load = async () => {
      try {
        const d = await (await fetch(`${API}/drivers/${selected}/history`)).json();
        if (stop) return;
        setDetail(d);
        trailSrc.setData(lineFC(d.trail));
        const pts: [number, number][] = [];
        const o = d.activeOrder;
        if (d.position && o) {
          pts.push([d.position.lng, d.position.lat]);
          if (o.status === "assigned") pts.push([o.pickup_lng, o.pickup_lat]);
          pts.push([o.dropoff_lng, o.dropoff_lat]);
        }
        planSrc.setData(lineFC(pts));
      } catch {
        return;
      }
    };
    load();
    const id = window.setInterval(load, 3000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [selected, mapReady]);

  return (
    <div style={{ position: "relative", height: "100%", width: "100%" }}>
      <div ref={mapEl} style={{ position: "absolute", inset: 0 }} />
      <Panel
        connected={connected}
        latency={latency}
        driverCount={driverCount}
        zoneStats={zoneStats}
        orders={orders}
        drivers={drivers}
        selected={selected}
        detail={detail}
        onSelect={setSelected}
        onChanged={refresh}
      />
    </div>
  );
}
