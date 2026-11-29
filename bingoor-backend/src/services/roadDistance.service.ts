import mongoose from 'mongoose';
import { env } from '../config/env';
import { getIntegrations } from './integrations.service';
import { haversineKm } from '../utils/helpers';

/**
 * Distance by the SHORTEST ROAD route, the way a map app lists its alternatives, not a straight line and not
 * merely the quickest road. Delivery time, delivery fees, the rider's pay and the route the rider is sent on
 * all go by this one route, so every screen shows the same kilometres.
 *
 * Roads come from Google Directions, exactly like the rider's "Navigate to customer" map (Google's routes, the
 * shortest of them, from the warehouse / rider TO the customer), using GOOGLE_DIRECTIONS_API_KEY or else the Google
 * Maps key saved in the admin panel. If Google refuses the key (e.g. it only works on the website), an OSRM routing
 * server (OpenStreetMap) is used instead and the admin panel says why. Each is asked for its alternative routes and the shortest by distance is
 * used. When nothing can answer, the straight line plus a road allowance is used, marked `road: false`, and the
 * real road is asked for again on the next request.
 */
export interface Pt { lat: number; lng: number }
export interface RoadLeg { km: number; road: boolean }

/** Roads are rarely straight: an estimate is the straight line times this. */
export const ROAD_FACTOR = 1.35;
const ROAD_TTL_MS = 12 * 3600_000; // roads do not change by the hour
const NO_ROAD_TTL_MS = 10 * 60_000; // the service answered but found no road to a place
const DOWN_FOR_MS = 20_000; // after a failure, do not wait on the service again for a moment
const GOOGLE_DENIED_FOR_MS = 3600_000; // a refused key is not retried for an hour
const MAX_ENTRIES = 20_000;
const TIMEOUT_MS = 3500;

const round2 = (n: number) => Math.round(n * 100) / 100;
const cell = (p: Pt) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`; // ~11 m
const key = (a: Pt, b: Pt) => `${cell(a)}>${cell(b)}`;

export interface RoadRoute extends RoadLeg {
  /** The road to draw, as [lat, lng] points; null when the real road is not known (never a straight line). */
  points: [number, number][] | null;
}

const routeCache = new Map<string, { value: RoadRoute; until: number }>();
let downUntil = 0;
let googleDownUntil = 0;
/** What the last Google call said, for the admin panel's "Road distance" check. */
let googleStatus: { at: Date; status: string; message?: string } | null = null;
export const roadProviderStatus = () => googleStatus;
export const clearRoadCache = () => { routeCache.clear(); downUntil = 0; googleDownUntil = 0; };

/** The Mapbox public token the rider's navigation uses, so the km shown match the navigation route exactly. */
async function mapboxToken(): Promise<string | undefined> {
  if (process.env.MAPBOX_TOKEN) return process.env.MAPBOX_TOKEN;
  if (mongoose.connection.readyState !== 1) return undefined;
  try { return (await getIntegrations()).mapboxToken; } catch { return undefined; }
}

let mapboxDownUntil = 0;
/** Mapbox Directions with alternatives: the shortest by distance. Null when it cannot answer. */
async function mapboxShortest(from: Pt, to: Pt): Promise<{ km: number; points: [number, number][] } | null> {
  if (Date.now() < mapboxDownUntil) return null;
  const token = await mapboxToken();
  if (!token) return null;
  try {
    const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${coord(from)};${coord(to)}?alternatives=true&overview=full&geometries=geojson&access_token=${encodeURIComponent(token)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const json = res.ok ? await res.json() : null;
    if (json?.code === 'Ok' && Array.isArray(json.routes) && json.routes.length) {
      const best = [...json.routes].sort((a: any, b: any) => (a.distance ?? Infinity) - (b.distance ?? Infinity))[0];
      if (typeof best?.distance === 'number') return { km: round2(best.distance / 1000), points: (best.geometry?.coordinates ?? []).map(([lng, lat]: number[]) => [lat, lng] as [number, number]) };
    }
    if (res.status === 401 || res.status === 403) mapboxDownUntil = Date.now() + GOOGLE_DENIED_FOR_MS;
    return null;
  } catch {
    return null;
  }
}

/** The Google key: a server key if one is set, else the Maps key the admin saved (the same one the maps use). */
async function googleKey(): Promise<string | undefined> {
  if (process.env.GOOGLE_DIRECTIONS_API_KEY) return process.env.GOOGLE_DIRECTIONS_API_KEY;
  if (mongoose.connection.readyState !== 1) return undefined;
  try { return (await getIntegrations()).googleMapsApiKey; } catch { return undefined; }
}

function remember(k: string, value: RoadRoute, ttl: number) {
  if (routeCache.size >= MAX_ENTRIES) routeCache.delete(routeCache.keys().next().value as string);
  routeCache.set(k, { value, until: Date.now() + ttl });
}

/** Tests that only care about the rest of the shop set ROAD_DISTANCE_MODE=straight so they never reach the network. */
const straightMode = () => process.env.ROAD_DISTANCE_MODE === 'straight';
const straight = (a: Pt, b: Pt): RoadLeg => ({ km: round2(haversineKm(a.lat, a.lng, b.lat, b.lng)), road: true });
const estimate = (a: Pt, b: Pt): RoadLeg => ({ km: round2(haversineKm(a.lat, a.lng, b.lat, b.lng) * ROAD_FACTOR), road: false });
const coord = (p: Pt) => `${p.lng},${p.lat}`;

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

/** A few points along a road (not its ends), so a map app that is given them as stops follows this same road. */
export function waypointsAlong(points: [number, number][], count: number): Pt[] {
  if (points.length < 3 || count < 1) return [];
  const out: Pt[] = [];
  for (let n = 1; n <= count; n++) {
    const p = points[Math.round((n * (points.length - 1)) / (count + 1))];
    out.push({ lat: Math.round(p[0] * 1e5) / 1e5, lng: Math.round(p[1] * 1e5) / 1e5 });
  }
  return out;
}

/** Google Directions with alternatives: the shortest by distance. Null when it cannot answer. */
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

/** OSRM with alternatives: the shortest by distance. `undefined` = the service did not answer; `null` = no road there. */
async function osrmShortest(from: Pt, to: Pt): Promise<{ km: number; points: [number, number][] } | null | undefined> {
  if (Date.now() < downUntil) return undefined;
  const fail = () => { downUntil = Date.now() + DOWN_FOR_MS; return undefined; };
  try {
    const res = await fetch(`${env.OSRM_URL.replace(/\/$/, '')}/route/v1/driving/${coord(from)};${coord(to)}?alternatives=3&overview=simplified&geometries=geojson`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': 'BingoorApp/1.0 (road distance)' } });
    if (!res.ok) return fail();
    const json = await res.json();
    if (json?.code !== 'Ok' || !Array.isArray(json.routes) || !json.routes.length) return null;
    const best = [...json.routes].sort((a: any, b: any) => (a.distance ?? Infinity) - (b.distance ?? Infinity))[0];
    if (typeof best?.distance !== 'number') return null;
    return { km: round2(best.distance / 1000), points: (best.geometry?.coordinates ?? []).map(([lng, lat]: number[]) => [lat, lng] as [number, number]) };
  } catch {
    return fail();
  }
}

/** The shortest road from one place to another, with the road itself. Never throws. */
export async function roadRoute(from: Pt, to: Pt): Promise<RoadRoute> {
  if (straightMode()) return { ...straight(from, to), points: null };
  const k = key(from, to);
  const hit = routeCache.get(k);
  if (hit && hit.until > Date.now()) return hit.value;
  // Mapbox first, so the km shown everywhere matches the rider's Mapbox navigation route exactly; then Google, then OSRM.
  const found = (await mapboxShortest(from, to)) ?? (await googleShortest(from, to)) ?? (await osrmShortest(from, to));
  if (found) {
    const value: RoadRoute = { km: found.km, road: true, points: found.points.length > 1 ? found.points : null };
    remember(k, value, ROAD_TTL_MS);
    return value;
  }
  const value: RoadRoute = { ...estimate(from, to), points: null };
  // Only when the service answered "no road there" is the estimate remembered; a service that is down is retried.
  if (found === null) remember(k, value, NO_ROAD_TTL_MS);
  return value;
}

/** Shortest-road km from each place in `froms` TO one place (e.g. every warehouse to the customer). Never throws. */
export async function roadLegsTo(froms: Pt[], to: Pt): Promise<RoadLeg[]> {
  if (straightMode()) return froms.map((f) => straight(f, to));
  return Promise.all(froms.map(async (f) => { const r = await roadRoute(f, to); return { km: r.km, road: r.road }; }));
}

/** Admin "Road distance" check: asks Google now (ignoring any pause) and says which service answered and why. */
export async function testRoadDistance(from: Pt, to: Pt) {
  googleDownUntil = 0;
  routeCache.delete(key(from, to));
  mapboxDownUntil = 0;
  const hasMapbox = !!(await mapboxToken());
  const mapbox = hasMapbox ? await mapboxShortest(from, to) : null;
  if (mapbox) return { provider: 'mapbox' as const, km: mapbox.km, mapboxToken: true, googleKey: false, google: null as typeof googleStatus };
  const hasKey = !!(await googleKey());
  const google = hasKey ? await googleShortest(from, to) : null;
  const r = google ? { km: google.km, road: true } : await roadRoute(from, to);
  const provider = google ? 'google' : r.road ? 'osrm' : 'estimate';
  return { provider, km: r.km, mapboxToken: hasMapbox, googleKey: hasKey, google: googleStatus };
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
