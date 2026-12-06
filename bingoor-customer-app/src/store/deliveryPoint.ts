import { useSyncExternalStore } from 'react';
import type { Address } from '../types';

/**
 * Delivery point (default address pin). The API client adds it to home,
 * product list and search requests. The rounded "lat,lng" key is part of the
 * cache args so moving the pin refetches.
 */
type Point = { lat: number; lng: number };

let point: Point | null = null;
let key = '';
const listeners = new Set<() => void>();

/** Rounded to ~100 m so nearby customers share cached server responses. */
const round = (n: number) => Math.round(n * 1000) / 1000;

export function setDeliveryPoint(next: Point | null) {
  const nextKey = next ? `${round(next.lat)},${round(next.lng)}` : '';
  if (point?.lat === next?.lat && point?.lng === next?.lng) return;
  point = next ? { ...next } : null;
  key = nextKey;
  listeners.forEach((l) => l());
}

/** Picks the default address's pin (or any pinned address) from a list. */
export function syncPointFromAddresses(addresses: Address[] | undefined) {
  const pinned = addresses?.find((a) => a.isDefault && a.location) ?? addresses?.find((a) => a.location);
  if (pinned?.location) setDeliveryPoint(pinned.location);
}

export function deliveryPointParams(): Point | null {
  return point;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The current point as a cache key ('' when unknown). */
export function useDeliveryPointKey(): string {
  return useSyncExternalStore(subscribe, () => key);
}
