import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

export type Hub = { id: string; name: string; lat: number; lng: number };
export type LngLat = [number, number];

const here = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.join(here, "../cache/routes.json");

const cache: Record<string, LngLat[]> = fs.existsSync(CACHE_FILE)
  ? JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"))
  : {};

const keyFor = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function getRoute(a: Hub, b: Hub): LngLat[] {
  const stored = cache[keyFor(a.id, b.id)];
  if (!stored) {
    throw new Error(`Missing route ${a.id} to ${b.id}. Run: npm run warm`);
  }
  return a.id < b.id ? stored : [...stored].reverse();
}

async function fetchRoute(a: Hub, b: Hub): Promise<LngLat[]> {
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OSRM returned ${res.status}`);
  const data: any = await res.json();
  const coords: LngLat[] = data.routes?.[0]?.geometry?.coordinates;
  if (!coords) throw new Error("OSRM returned no route");
  return coords.map(([lng, lat]) => [
    Math.round(lng * 1e5) / 1e5,
    Math.round(lat * 1e5) / 1e5,
  ]);
}

export async function warmCache(hubs: Hub[]) {
  for (let i = 0; i < hubs.length; i++) {
    for (let j = i + 1; j < hubs.length; j++) {
      const [a, b] = hubs[i].id < hubs[j].id ? [hubs[i], hubs[j]] : [hubs[j], hubs[i]];
      const key = keyFor(a.id, b.id);
      if (cache[key]) continue;
      cache[key] = await fetchRoute(a, b);
      fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
      console.log(`cached ${a.name} to ${b.name}`);
      await sleep(1200);
    }
  }
}
