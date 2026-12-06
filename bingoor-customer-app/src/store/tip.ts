import { useSyncExternalStore } from 'react';

/** Rider tip from the cart, carried to checkout (Rs, 0 = none). */
let tip = 0;
const listeners = new Set<() => void>();

export function setTip(next: number) {
  tip = Math.max(0, Math.min(500, Math.round(next) || 0));
  listeners.forEach((l) => l());
}

export function getTip() {
  return tip;
}

export function useTip(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => tip,
  );
}
