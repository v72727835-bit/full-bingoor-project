'use client';

/**
 * Delivery point (default address pin). Sent with home/product requests since
 * the catalogue depends on it. Stored in localStorage and broadcast as a window
 * event so the home feed reloads on change.
 */
export interface DeliveryPoint {
  lat: number;
  lng: number;
  label?: string;
  /** Set when the point came from GPS: the geocoded address, for the address form. */
  address?: {
    line?: string;
    line1?: string;
    area?: string;
    city?: string;
    state?: string;
    pincode?: string;
  };
  /** Metres; set for a GPS fix. */
  accuracy?: number;
  /** When it was set (ms), so a stale GPS fix is not trusted as "where I am now". */
  at?: number;
}

const KEY = 'bingoor_point';
export const POINT_EVENT = 'bingoor:point';

export function getDeliveryPoint(): DeliveryPoint | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as DeliveryPoint) : null;
  } catch {
    return null;
  }
}

export function setDeliveryPoint(point: DeliveryPoint | null) {
  if (typeof window === 'undefined') return;
  const before = JSON.stringify(getDeliveryPoint());
  try {
    if (point) localStorage.setItem(KEY, JSON.stringify(point));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked, just don't remember it */
  }
  if (JSON.stringify(point) !== before) window.dispatchEvent(new Event(POINT_EVENT));
}

/** Rounded to ~100 m so nearby customers share cached catalogue responses. */
export function pointParams(): { lat: number; lng: number } | null {
  const p = getDeliveryPoint();
  return p ? { lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 } : null;
}
