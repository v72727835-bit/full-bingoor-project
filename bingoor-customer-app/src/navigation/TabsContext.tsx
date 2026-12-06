import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { TabName } from './types';

interface TabsApi {
  active: TabName;
  goToTab: (name: TabName) => void;
}

const TabsContext = createContext<TabsApi | undefined>(undefined);
// goToTab is stable; separate context so tab-switch-only screens don't re-render
const GoToTabContext = createContext<((name: TabName) => void) | undefined>(undefined);

export interface TabScreenProps {
  /** True while this tab is the visible one - use it to refresh on entry. */
  active: boolean;
}

/**
 * Current tab. Lives above the stack navigator because pushed screens
 * (Checkout, Order placed) also switch tabs ("Continue shopping" -> Home);
 * inside MainTabs useTabs() would throw there.
 */
export function TabsProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<TabName>('home');
  const goToTab = useCallback((name: TabName) => setActive(name), []);
  const value = useMemo(() => ({ active, goToTab }), [active, goToTab]);
  return (
    <GoToTabContext.Provider value={goToTab}>
      <TabsContext.Provider value={value}>{children}</TabsContext.Provider>
    </GoToTabContext.Provider>
  );
}

/** Switches tabs without subscribing to which tab is showing. */
export function useGoToTab(): (name: TabName) => void {
  const go = useContext(GoToTabContext);
  if (!go) throw new Error('useGoToTab must be used inside <TabsProvider>');
  return go;
}

export function useTabs(): TabsApi {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error('useTabs must be used inside <TabsProvider>');
  return ctx;
}
