/**
 * Current position and its address.
 *
 * A single getCurrentPosition() often returns a cached or wifi/cell fix that's
 * hundreds of metres off, so we watch GPS for a few seconds (no cache) and keep
 * the most accurate reading, stopping early under ~25 m.
 *
 * Address lookups: Google Geocoding only. If unavailable the customer types it.
 */
import { matchState } from './india';
import { MapsConfig, loadGoogleMaps } from './mapBase';

export interface Fix {
  lat: number;
  lng: number;
  /** Metres. */
  accuracy: number;
}

export interface PlaceParts {
  city?: string;
  state?: string;
  pincode?: string;
  line?: string;
  line1?: string;
  area?: string;
}

export interface PlaceHit {
  display_name: string;
  lat: string;
  lon: string;
}

let maps: MapsConfig | null = null;
let mapsKnown: () => void = () => undefined;
// the location step can run before public settings (Maps key) arrive, so wait briefly for them
const mapsReady = new Promise<void>((resolve) => {
  mapsKnown = resolve;
});
/** Called by SettingsProvider once the public settings arrive. */
export function setGeoMaps(cfg: MapsConfig | null | undefined) {
  maps = cfg ?? null;
  mapsKnown();
}
const googleKey = () => (maps?.provider === 'google' && maps.googleMapsApiKey) || null;

/**
 * Best position within `maxWaitMs`. Resolves early once within `goodEnoughM`;
 * rejects with GeolocationPositionError if nothing comes.
 */
export function accuratePosition({ goodEnoughM = 25, maxWaitMs = 12000, onFix }: { goodEnoughM?: number; maxWaitMs?: number; onFix?: (fix: Fix) => void } = {}): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject({ code: 2, message: 'Geolocation is not available' });
      return;
    }
    let best: Fix | null = null;
    let done = false;
    const finish = (err?: GeolocationPositionError) => {
      if (done) return;
      done = true;
      navigator.geolocation.clearWatch(watch);
      clearTimeout(timer);
      if (best) resolve(best);
      else reject(err ?? { code: 3, message: 'Timed out' });
    };
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        if (!best || fix.accuracy < best.accuracy) {
          best = fix;
          onFix?.(fix);
        }
        if (fix.accuracy <= goodEnoughM) finish();
      },
      (err) => {
        // Permission refused ends it at once; a slow GPS keeps waiting for the timer.
        if (err.code === 1 || best) finish(err);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs },
    );
    const timer = setTimeout(() => finish(), maxWaitMs);
  });
}

/* ------------------------------ Google lookups ----------------------------- */

interface GComponent {
  long_name: string;
  types: string[];
}
interface GResult {
  formatted_address: string;
  address_components: GComponent[];
  geometry: { location: { lat: () => number; lng: () => number } };
}
type Geocoder = { geocode: (req: Record<string, unknown>) => Promise<{ results: GResult[] }> };

async function geocoder(): Promise<Geocoder | null> {
  await Promise.race([mapsReady, new Promise((r) => setTimeout(r, 4000))]);
  const key = googleKey();
  if (!key || !(await loadGoogleMaps(key))) return null;
  const g = (window as unknown as { google?: { maps?: { Geocoder?: new () => Geocoder } } }).google;
  return g?.maps?.Geocoder ? new g.maps.Geocoder() : null;
}

function fromGoogle(r: GResult): PlaceParts {
  const get = (...types: string[]) => r.address_components.find((c) => types.some((t) => c.types.includes(t)))?.long_name;
  const line1 = [get('premise', 'subpremise', 'street_number'), get('route')].filter(Boolean).join(', ');
  const state = get('administrative_area_level_1');
  return {
    city: get('locality', 'administrative_area_level_3', 'administrative_area_level_2'),
    state: matchState(state) || state,
    pincode: get('postal_code')?.replace(/\D/g, '').slice(0, 6),
    line: r.formatted_address,
    line1: line1 || undefined,
    area: get('sublocality_level_1', 'sublocality', 'neighborhood', 'sublocality_level_2'),
  };
}

/* ------------------------------ public lookups ----------------------------- */

/** City, state, PIN and street for a pin. Failure just returns nothing. */
export async function reverseGeocode(lat: number, lng: number): Promise<PlaceParts> {
  try {
    const gc = await geocoder();
    if (gc) {
      // timeout the geocode; on timeout keep the GPS pin with no address
      const { results } = await Promise.race([
        gc.geocode({ location: { lat, lng } }),
        new Promise<{ results: GResult[] }>((_, rej) => setTimeout(() => rej(new Error('geocode timeout')), 8000)),
      ]);
      // The most specific result (a street address / building) comes first.
      if (results?.length) {
        const parts = fromGoogle(results[0]);
        // A PIN or city missing on the first result is usually on the next ones.
        for (const r of results.slice(1)) {
          const more = fromGoogle(r);
          parts.pincode ||= more.pincode;
          parts.city ||= more.city;
          parts.area ||= more.area;
          parts.state ||= more.state;
        }
        return parts;
      }
    }
  } catch {
    /* Keep the GPS pin; address details can be entered manually. */
  }
  return {};
}

/** Places matching a PIN code, landmark or street, in India. */
export async function searchPlaces(q: string): Promise<PlaceHit[]> {
  try {
    const gc = await geocoder();
    if (gc) {
      const { results } = await gc.geocode({ address: q, componentRestrictions: { country: 'IN' } });
      if (results?.length)
        return results.slice(0, 5).map((r) => ({
          display_name: r.formatted_address,
          lat: String(r.geometry.location.lat()),
          lon: String(r.geometry.location.lng()),
        }));
    }
  } catch {
    throw new Error('Google Maps search is unavailable. Please retry.');
  }
  throw new Error('Google Maps search is unavailable. Please retry.');
}

/** Straight-line distance in metres between two points. */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Street-level name for header and address card, e.g. "Tonk Road, Sanganer, Jaipur". */
export function shortPlace(p: PlaceParts): string {
  return [p.line1 || p.area, p.line1 ? p.area : undefined, p.city].filter(Boolean).join(', ');
}

/**
 * Current spot + address in one call. `onFix` gets the first reading right
 * away so the UI can move before GPS settles.
 */
export async function detectHere(onFix?: (fix: Fix) => void): Promise<Fix & { place: PlaceParts }> {
  const fix = await accuratePosition({ onFix });
  const place = await reverseGeocode(fix.lat, fix.lng);
  return { ...fix, place };
}
