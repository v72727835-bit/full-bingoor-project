import mongoose from 'mongoose';
import { getIntegrations } from './integrations.service';
import { haversineKm } from '../utils/helpers';

/**
 * Distance along the shortest road route (not straight line, not the fastest
 * route). ETA, fees, rider pay and the rider's route all use this one route so
 * every screen shows the same km.
 *
 * Google Directions only (see AGENTS.md, no other provider or fallback provider).
 * Same as the rider's "Navigate to customer": ask for alternatives from
 * warehouse/rider to customer and take the shortest. Key is GOOGLE_DIRECTIONS_API_KEY
 * or the admin's Maps key. If Google can't answer (no key, refused or
 * referrer-restricted key, network error) we use straight line + a road allowance,
 * marked `road: false` so it shows as an estimate and is retried next time.
 */
export interface Pt { lat: number; lng: number }
export interface RoadLeg { km: number; road: boolean }

/** Roads are rarely straight: an estimate is the straight line times this. */
export const ROAD_FACTOR = 1.35;
const ROAD_TTL_MS = 12 * 3600_000; // roads do not change by the hour
const NO_ROAD_TTL_MS = 10 * 60_000; // the service answered but found no road to a place
const GOOGLE_DENIED_FOR_MS = 3600_000; // a refused key is not retried for an hour
const MAX_ENTRIES = 20_000;
const TIMEOUT_MS = 3500;

const round2 = (n: number) => Math.round(n * 100) / 100;
const cell = (p: Pt) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`; // ~11 m
const key = (a: Pt, b: Pt) => `${cell(a)}>${cell(b)}`;

export interface RoadRoute extends RoadLeg {
  /** Route polyline as [lat, lng]; null if the real road isn't known. */
  points: [number, number][] | null;
}

const routeCache = new Map<string, { value: RoadRoute; until: number }>();
let googleDownUntil = 0;
/** What the last Google call said, for the admin panel's "Road distance" check. */
let googleStatus: { at: Date; status: string; message?: string } | null = null;
export const roadProviderStatus = () => googleStatus;
export const clearRoadCache = () => { routeCache.clear(); googleDownUntil = 0; };

/** Server key if set, else the admin's Maps key. */
async function googleKey(): Promise<string | undefined> {
  if (process.env.GOOGLE_DIRECTIONS_API_KEY) return process.env.GOOGLE_DIRECTIONS_API_KEY;
  if (mongoose.connection.readyState !== 1) return undefined;
  try { return (await getIntegrations()).googleMapsApiKey; } catch { return undefined; }
}

function remember(k: string, value: RoadRoute, ttl: number) {
  if (routeCache.size >= MAX_ENTRIES) routeCache.delete(routeCache.keys().next().value as string);
  routeCache.set(k, { value, until: Date.now() + ttl });
}

/** Tests set ROAD_DISTANCE_MODE=straight to stay off the network. */
const straightMode = () => process.env.ROAD_DISTANCE_MODE === 'straight';
const straight = (a: Pt, b: Pt): RoadLeg => ({ km: round2(haversineKm(a.lat, a.lng, b.lat, b.lng)), road: true });
const estimate = (a: Pt, b: Pt): RoadLeg => ({ km: round2(haversineKm(a.lat, a.lng, b.lat, b.lng) * ROAD_FACTOR), road: false });

/** Google's encoded polyline -> [lat, lng] points. */
export function decodePolyline(encoded: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < encoded.length) {
    for (const axis of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do { b = encoded.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta; else lng += delta;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

/** A few points along the route (not the ends), passed as stops so map apps follow the same road. */
export function waypointsAlong(points: [number, number][], count: number): Pt[] {
  if (points.length < 3 || count < 1) return [];
  const out: Pt[] = [];
  for (let n = 1; n <= count; n++) {
    const p = points[Math.round((n * (points.length - 1)) / (count + 1))];
    out.push({ lat: Math.round(p[0] * 1e5) / 1e5, lng: Math.round(p[1] * 1e5) / 1e5 });
  }
  return out;
}

/** Directions with alternatives, shortest by distance. Null if it can't answer. */
async function googleShortest(from: Pt, to: Pt): Promise<{ km: number; points: [number, number][] } | null> {
  if (Date.now() < googleDownUntil) return null;
  const apiKey = await googleKey();
  if (!apiKey) return null;
  try {
    const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&mode=driving&alternatives=true&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const json = res.ok ? await res.json() : null;
    googleStatus = { at: new Date(), status: String(json?.status ?? `HTTP ${res.status}`), message: json?.error_message };
    if (json?.status === 'OK' && Array.isArray(json.routes) && json.routes.length) {
      const best = [...json.routes].sort((a: any, b: any) => (a.legs?.[0]?.distance?.value ?? Infinity) - (b.legs?.[0]?.distance?.value ?? Infinity))[0];
      const meters = best?.legs?.[0]?.distance?.value;
      if (typeof meters === 'number') return { km: round2(meters / 1000), points: best.overview_polyline?.points ? decodePolyline(best.overview_polyline.points) : [] };
    }
    // A refused key (restricted to websites, API off, billing) is not retried for a while.
    if (json?.status === 'REQUEST_DENIED' || json?.status === 'OVER_QUERY_LIMIT') googleDownUntil = Date.now() + GOOGLE_DENIED_FOR_MS;
    return null;
  } catch {
    return null;
  }
}

/** The shortest road from one place to another, with the road itself. Never throws. */
export async function roadRoute(from: Pt, to: Pt): Promise<RoadRoute> {
  if (straightMode()) return { ...straight(from, to), points: null };
  const k = key(from, to);
  const hit = routeCache.get(k);
  if (hit && hit.until > Date.now()) return hit.value;
  // Google only, so km everywhere matches the rider's navigation route
  const found = await googleShortest(from, to);
  if (found) {
    const value: RoadRoute = { km: found.km, road: true, points: found.points.length > 1 ? found.points : null };
    remember(k, value, ROAD_TTL_MS);
    return value;
  }
  const value: RoadRoute = { ...estimate(from, to), points: null };
  // cache the estimate only for a real "no route"; outages get retried
  if (found === null) remember(k, value, NO_ROAD_TTL_MS);
  return value;
}

/** Shortest road km from each of `froms` to one place (e.g. every warehouse -> customer). Never throws. */
export async function roadLegsTo(froms: Pt[], to: Pt): Promise<RoadLeg[]> {
  if (straightMode()) return froms.map((f) => straight(f, to));
  return Promise.all(froms.map(async (f) => { const r = await roadRoute(f, to); return { km: r.km, road: r.road }; }));
}

/** Admin "Road distance" check: call Google now (ignores any pause) and report whether it answered, or why not. */
export async function testRoadDistance(from: Pt, to: Pt) {
  googleDownUntil = 0;
  routeCache.delete(key(from, to));
  const hasKey = !!(await googleKey());
  const google = hasKey ? await googleShortest(from, to) : null;
  if (google) return { provider: 'google' as const, km: google.km, googleKey: true, google: googleStatus };
  const r = await roadRoute(from, to);
  return { provider: 'estimate' as const, km: r.km, googleKey: hasKey, google: googleStatus };
}

/** Shortest-road km from `from` to each place in `tos`. Never throws. */
export async function roadLegs(from: Pt, tos: Pt[]): Promise<RoadLeg[]> {
  if (straightMode()) return tos.map((t) => straight(from, t));
  return Promise.all(tos.map(async (t) => { const r = await roadRoute(from, t); return { km: r.km, road: r.road }; }));
}

/** Shortest-road km from one place to another. Never throws. */
export async function roadKm(from: Pt, to: Pt): Promise<number> {
  return (await roadLegs(from, [to]))[0].km;
}
