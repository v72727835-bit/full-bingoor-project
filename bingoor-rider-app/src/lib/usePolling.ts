import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';

/**
 * Runs `task` now and then every `intervalMs` while the app is open. In the
 * background it slows to `backgroundMs` (or stops when that is not given), and
 * it runs at once when the rider comes back to the app.
 */
export function usePolling(task: () => unknown, intervalMs: number, backgroundMs?: number): void {
  const latest = useRef(task);
  latest.current = task;

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const run = () => { void latest.current(); };
    const every = (ms: number) => {
      if (timer) clearInterval(timer);
      timer = setInterval(run, ms);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    run();
    if (AppState.currentState === 'background') {
      if (backgroundMs) every(backgroundMs);
    } else every(intervalMs);
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') { run(); every(intervalMs); }
      else if (state === 'background') { if (backgroundMs) every(backgroundMs); else stop(); }
    });
    return () => { stop(); sub.remove(); };
  }, [intervalMs, backgroundMs]);
}
