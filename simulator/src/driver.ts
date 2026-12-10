import { getRoute } from "./routing.js";
import type { Hub, LngLat } from "./routing.js";

export type SimFix = { driverId: number; lat: number; lng: number; accuracy: number };

export type Task = {
  orderId: number;
  pickup: number;
  dropoff: number;
  phase: "to_pickup" | "at_pickup" | "to_dropoff" | "at_dropoff";
};

export interface Control {
  isHuman(driverId: number): boolean;
  orderStatus(orderId: number): string | undefined;
  call(action: "pickup" | "deliver", orderId: number, driverId: number): void;
}

const DWELL_SECONDS = 15;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function haversine(a: LngLat, b: LngLat) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export class SimDriver {
  private rng: () => number;
  private speed: number;
  private from: number;
  private to: number;
  private route: LngLat[] = [];
  private cum: number[] = [];
  private dist = 0;
  private seg = 0;
  private dropLeft = 0;
  private stopHub = -1;
  private dwell = 0;
  private cooldown = 0;
  task: Task | null = null;
  meters = 0;
  taskMeters = 0;

  constructor(public readonly id: number, seed: number, private hubs: Hub[]) {
    this.rng = mulberry32(seed * 1000 + id);
    this.speed = 6 + this.rng() * 5;
    this.from = Math.floor(this.rng() * hubs.length);
    this.to = this.pickNext(this.from);
    this.loadLeg();
  }

  assign(task: Task) {
    this.task = task;
  }

  clearTask() {
    this.task = null;
    if (this.stopHub >= 0) this.resume(false);
  }

  private pickNext(from: number) {
    let next = Math.floor(this.rng() * this.hubs.length);
    if (next === from) next = (next + 1) % this.hubs.length;
    return next;
  }

  private loadLeg() {
    this.route = getRoute(this.hubs[this.from], this.hubs[this.to]);
    this.cum = [0];
    for (let i = 1; i < this.route.length; i++) {
      this.cum.push(this.cum[i - 1] + haversine(this.route[i - 1], this.route[i]));
    }
    this.dist = 0;
    this.seg = 0;
  }

  private positionAt(d: number): LngLat {
    while (this.seg < this.cum.length - 2 && this.cum[this.seg + 1] < d) this.seg++;
    const a = this.route[this.seg];
    const b = this.route[this.seg + 1] ?? a;
    const len = this.cum[this.seg + 1] - this.cum[this.seg];
    const t = len > 0 ? Math.min(1, (d - this.cum[this.seg]) / len) : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  private position(): LngLat {
    if (this.stopHub >= 0) {
      const h = this.hubs[this.stopHub];
      return [h.lng, h.lat];
    }
    return this.positionAt(this.dist);
  }

  private gauss() {
    const u = Math.max(this.rng(), 1e-9);
    const v = this.rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  private nextTarget(hub: number) {
    const t = this.task;
    if (t && t.phase === "to_pickup" && hub !== t.pickup) return t.pickup;
    if (t && t.phase === "to_dropoff" && hub !== t.dropoff) return t.dropoff;
    return this.pickNext(hub);
  }

  private startStop(hub: number, phase: "at_pickup" | "at_dropoff") {
    this.stopHub = hub;
    this.task!.phase = phase;
    this.dwell = DWELL_SECONDS;
    this.cooldown = 0;
  }

  private arrive(hub: number): boolean {
    const t = this.task;
    if (!t) return false;
    if (t.phase === "to_pickup" && hub === t.pickup) {
      this.startStop(hub, "at_pickup");
      return true;
    }
    if (t.phase === "to_dropoff" && hub === t.dropoff) {
      this.startStop(hub, "at_dropoff");
      return true;
    }
    return false;
  }

  private resume(toDropoff: boolean) {
    const hub = this.stopHub;
    this.stopHub = -1;
    this.from = hub;
    if (toDropoff && this.task) {
      this.task.phase = "to_dropoff";
      this.to = this.task.dropoff;
    } else {
      this.to = this.pickNext(hub);
    }
    this.loadLeg();
  }

  private move(speedup: number) {
    const step = this.speed * speedup;
    this.meters += step;
    if (this.task) this.taskMeters += step;
    this.dist += step;
    let total = this.cum[this.cum.length - 1];
    while (this.dist >= total) {
      const over = this.dist - total;
      const hub = this.to;
      if (this.arrive(hub)) return;
      this.from = hub;
      this.to = this.nextTarget(hub);
      this.loadLeg();
      this.dist = over;
      total = this.cum[this.cum.length - 1];
    }
  }

  private handleStop(speedup: number, ctl: Control) {
    const t = this.task!;
    const status = ctl.orderStatus(t.orderId);
    if (t.phase === "at_pickup") {
      if (status === "picked_up") {
        this.resume(true);
        return;
      }
    } else if (status === "delivered") {
      this.task = null;
      this.resume(false);
      return;
    }
    this.dwell -= speedup;
    if (this.cooldown > 0) this.cooldown--;
    if (this.dwell <= 0 && this.cooldown === 0 && !ctl.isHuman(this.id)) {
      ctl.call(t.phase === "at_pickup" ? "pickup" : "deliver", t.orderId, this.id);
      this.cooldown = 2;
    }
  }

  step(speedup: number, ctl: Control): SimFix | null {
    if (this.task && this.stopHub >= 0) this.handleStop(speedup, ctl);
    else this.move(speedup);

    const [lng, lat] = this.position();

    if (this.dropLeft > 0) {
      this.dropLeft--;
      return null;
    }
    if (this.rng() < 0.01) {
      this.dropLeft = 5 + Math.floor(this.rng() * 11);
      return null;
    }

    const bad = this.rng() < 0.02;
    const accuracy = bad ? 80 + this.rng() * 70 : 5 + this.rng() * 10;
    const offset = bad ? 50 + this.rng() * 100 : Math.abs(this.gauss()) * (accuracy / 2);
    const bearing = this.rng() * 2 * Math.PI;
    const dLat = (offset * Math.cos(bearing)) / 111320;
    const dLng = (offset * Math.sin(bearing)) / (111320 * Math.cos((lat * Math.PI) / 180));

    return { driverId: this.id, lat: lat + dLat, lng: lng + dLng, accuracy };
  }
}
