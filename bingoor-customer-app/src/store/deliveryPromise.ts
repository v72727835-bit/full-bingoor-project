import { useSyncExternalStore } from 'react';

/**
 * Delivery promise for the current location ("19 min" < 15 km, "Next day" 15-30,
 * "3 days" beyond). Home gets it from the server and shares it here so every
 * product card matches the header.
 */
let promise = '19 minute delivery';
const listeners = new Set<() => void>();

export function setDeliveryPromise(next: string) {
  const text = next.trim();
  if (!text || text === promise) return;
  promise = text;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useDeliveryPromise(): string {
  return useSyncExternalStore(subscribe, () => promise, () => promise);
}
