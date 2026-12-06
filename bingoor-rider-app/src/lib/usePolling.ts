import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';

/**
 * Runs `task` now and then every `intervalMs`, but only while the app is in the
 * foreground. When the rider switches to another app or locks the phone the
 * timer stops (no requests are sent for a screen nobody is looking at), and the
 * moment the app is opened again `task` runs at once, so the rider sees fresh
 * orders immediately instead of waiting for the next tick.
 *
 * `task` may change between renders; the latest one is always used and the
 * timer is not restarted for it.
 */
export function usePolling(task: () => unknown, intervalMs: number, enabled = true): void {
  const latest = useRef(task);
  latest.current = task;

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const run = () => { void latest.current(); };
    const start = () => {
      if (timer) return;
      run();
      timer = setInterval(run, intervalMs);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState !== 'background') start();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') start();
      else if (state === 'background') stop();
    });
    return () => { stop(); sub.remove(); };
  }, [intervalMs, enabled]);
}
