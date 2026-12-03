import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getErrorMessage } from '../api/client';
import * as userApi from '../api/user';
import { ProductSummary } from '../types';
import { useToast } from '../ui/Toast';
import { tapAdd } from '../utils/haptics';
import { useAuth } from './AuthContext';

interface WishlistApi {
  items: ProductSummary[];
  ids: Set<string>;
  loading: boolean;
  refresh: () => Promise<void>;
  isSaved: (productId: string) => boolean;
  toggle: (product: Pick<ProductSummary, '_id' | 'name'>) => Promise<void>;
}

const WishlistContext = createContext<WishlistApi | undefined>(undefined);

/**
 * Wishlist state shared by the heart button on every card and the Saved page.
 * The toggle updates locally first so the heart fills instantly, then reverts
 * if the server rejects it.
 */
/* Which products are saved, kept outside React state so a heart tap re-renders only that one card. */
let savedIds = new Set<string>();
const listeners = new Set<() => void>();
const publishSaved = (next: Set<string>) => {
  savedIds = next;
  listeners.forEach((l) => l());
};
const subscribeSaved = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** True when this product is in the wishlist. Re-renders only when THIS product's state changes. */
export function useIsSaved(productId: string): boolean {
  return useSyncExternalStore(subscribeSaved, () => savedIds.has(productId), () => savedIds.has(productId));
}

type Toggle = (product: Pick<ProductSummary, '_id' | 'name'>) => Promise<void>;
const ToggleContext = createContext<Toggle | undefined>(undefined);

/** The heart's action, stable across renders (cards using it never re-render because the wishlist changed). */
export function useWishlistToggle(): Toggle {
  const t = useContext(ToggleContext);
  if (!t) throw new Error('useWishlistToggle must be used inside <WishlistProvider>');
  return t;
}

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const [items, setItems] = useState<ProductSummary[]>([]);
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  const setAll = useCallback((next: Set<string>) => {
    publishSaved(next);
    setIds(next);
  }, []);

  const refresh = useCallback(async () => {
    if (!user) {
      setItems([]);
      setAll(new Set());
      return;
    }
    setLoading(true);
    try {
      const list = await userApi.fetchWishlist();
      setItems(list);
      setAll(new Set(list.map((p) => p._id)));
    } catch {
      // Silent - a wishlist that fails to load is not worth interrupting for
    } finally {
      setLoading(false);
    }
  }, [user, setAll]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const isSaved = useCallback((productId: string) => ids.has(productId), [ids]);

  // Instant: the heart and the message change at once; the server is told in the background and the change is
  // undone (with a message) only if it refuses. No full reload of the list afterwards.
  const toggle = useCallback<Toggle>(
    async (product) => {
      const saved = savedIds.has(product._id);
      tapAdd(); // the same short buzz as ADD, on save and on remove
      const next = new Set(savedIds);
      if (saved) next.delete(product._id);
      else next.add(product._id);
      setAll(next);
      if (saved) setItems((prev) => prev.filter((p) => p._id !== product._id));
      else if ('price' in product) setItems((prev) => [product as ProductSummary, ...prev.filter((p) => p._id !== product._id)]);
      toastRef.current.success(saved ? 'Product is removed from wish list' : 'Product is added to wish list');
      try {
        if (saved) await userApi.removeFromWishlist(product._id);
        else await userApi.addToWishlist(product._id);
      } catch (err) {
        const back = new Set(savedIds);
        if (saved) back.add(product._id);
        else back.delete(product._id);
        setAll(back);
        toastRef.current.error(getErrorMessage(err));
        void refresh();
      }
    },
    [refresh, setAll],
  );

  const value = useMemo<WishlistApi>(
    () => ({ items, ids, loading, refresh, isSaved, toggle }),
    [items, ids, loading, refresh, isSaved, toggle],
  );

  return (
    <ToggleContext.Provider value={toggle}>
      <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
    </ToggleContext.Provider>
  );
}

export function useWishlist(): WishlistApi {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used inside <WishlistProvider>');
  return ctx;
}
