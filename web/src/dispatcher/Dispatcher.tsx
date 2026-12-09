import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { API, WS_URL } from "../lib/config";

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

export default function Dispatcher() {
  const mapEl = useRef<HTMLDivElement>(null);
  const [connected, setConnected] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const [driverCount, setDriverCount] = useState(0);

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
        }
      };
    }

    map.on("load", async () => {
      map.addSource("drivers", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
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

      for (const z of zones.features) {
        const ring: [number, number][] = z.geometry.coordinates[0];
        const lngs = ring.map((p) => p[0]);
        const lats = ring.map((p) => p[1]);
        const el = document.createElement("div");
        el.textContent = z.properties.name;
        el.style.cssText =
          "font:600 12px system-ui;color:#065f46;background:rgba(255,255,255,.85);padding:2px 6px;border-radius:4px;";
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
    };
  }, []);

  return (
    <div style={{ position: "relative", height: "100%", width: "100%" }}>
      <div ref={mapEl} style={{ position: "absolute", inset: 0 }} />
      <div
        style={{
          position: "absolute", top: 12, left: 12, background: "white", padding: "10px 12px",
          borderRadius: 8, boxShadow: "0 1px 6px rgba(0,0,0,.25)", fontSize: 13, lineHeight: 1.6,
        }}
      >
        <div><b>Dispatcher</b></div>
        <div>{connected ? "Connected" : "Disconnected"}</div>
        <div>Drivers on map: {driverCount}</div>
        <div>Avg update latency: {latency === null ? "n/a" : `${latency} ms`}</div>
      </div>
    </div>
  );
}
