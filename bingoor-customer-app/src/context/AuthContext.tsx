import axios from 'axios';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { fetchMe, loginRequest, logoutRequest, registerRequest, RegisterInput, socialLoginRequest, socialCodeLoginRequest } from '../api/auth';
import { setAccessToken, setSessionExpiredHandler } from '../api/client';
import { setDeliveryPoint, syncPointFromAddresses } from '../store/deliveryPoint';
import { tokenStore } from '../storage/tokens';
import { User } from '../types';

interface AuthContextValue {
  user: User | null;
  /** true while we check for a saved session at app start */
  initializing: boolean;
  /** The saved session could not be checked (no internet / server down); it is kept, not discarded. */
  offline: boolean;
  /** Check the saved session again after `offline`. */
  retry: () => void;
  signIn: (identifier: string, password: string) => Promise<void>;
  signUp: (input: RegisterInput) => Promise<void>;
  /** Set right after sign-up so the customer sees the login details they just created. */
  welcome: { phone: string; password: string } | null;
  dismissWelcome: () => void;
  signInSocial: (provider: 'google' | 'facebook', accessToken: string) => Promise<void>;
  signInCode: (provider: 'facebook' | 'instagram', input: { code: string; redirectUri: string }) => Promise<void>;
  signOut: () => Promise<void>;
  /** Push a freshly-saved profile into context without a round trip. */
  applyUser: (user: User) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [welcome, setWelcome] = useState<{ phone: string; password: string } | null>(null);
  const [offline, setOffline] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setOffline(false);
    setInitializing(true);
    setAttempt((n) => n + 1);
  }, []);

  // Restore a saved session (the API client refreshes an expired access token by itself)
  useEffect(() => {
    let cancelled = false;

    setSessionExpiredHandler(() => setUser(null));

    (async () => {
      try {
        const [access, refresh] = await Promise.all([tokenStore.getAccess(), tokenStore.getRefresh()]);
        if (!access && !refresh) return;
        setAccessToken(access);
        const me = await fetchMe();
        if (!cancelled) setUser(me);
      } catch (err) {
        // No internet, a timeout or a server error says nothing about the session: keep the
        // saved login and offer a retry. Only a rejected session (401/403) signs the customer out.
        if (axios.isAxiosError(err) && (!err.response || err.response.status >= 500)) {
          if (!cancelled) setOffline(true);
        } else {
          setAccessToken(null);
          if (axios.isAxiosError(err) && (err.response?.status === 401 || err.response?.status === 403)) {
            await tokenStore.clear();
          }
        }
      } finally {
        if (!cancelled) setInitializing(false);
      }
    })();

    return () => {
      cancelled = true;
      setSessionExpiredHandler(null);
    };
  }, [attempt]);

  const signIn = useCallback(async (identifier: string, password: string) => {
    const result = await loginRequest(identifier, password);
    await tokenStore.save(result.accessToken, result.refreshToken);
    setAccessToken(result.accessToken);
    setUser(result.user);
  }, []);

  const signUp = useCallback(async (input: RegisterInput) => {
    const result = await registerRequest(input);
    await tokenStore.save(result.accessToken, result.refreshToken);
    setAccessToken(result.accessToken);
    setWelcome({ phone: input.phone, password: input.password });
    setUser(result.user);
  }, []);

  const dismissWelcome = useCallback(() => setWelcome(null), []);

  const signInSocial = useCallback(async (provider: 'google' | 'facebook', accessToken: string) => {
    const result = await socialLoginRequest(provider, accessToken);
    await tokenStore.save(result.accessToken, result.refreshToken);
    setAccessToken(result.accessToken);
    setUser(result.user);
  }, []);

  const signInCode = useCallback(async (provider: 'facebook' | 'instagram', input: { code: string; redirectUri: string }) => {
    const result = await socialCodeLoginRequest(provider, input);
    await tokenStore.save(result.accessToken, result.refreshToken);
    setAccessToken(result.accessToken);
    setUser(result.user);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logoutRequest(await tokenStore.getRefresh());
    } catch {
      /* server unreachable - still log out locally */
    }
    await tokenStore.clear();
    setAccessToken(null);
    setUser(null);
  }, []);

  const applyUser = useCallback((next: User) => setUser(next), []);

  // Scope the catalogue to the signed-in customer's default address pin.
  useEffect(() => {
    if (user) syncPointFromAddresses(user.addresses);
    else setDeliveryPoint(null);
  }, [user]);

  const refreshUser = useCallback(async () => {
    try {
      setUser(await fetchMe());
    } catch {
      /* keep the cached profile if the refresh fails */
    }
  }, []);

  const value = useMemo(
    () => ({ user, initializing, offline, retry, signIn, signUp, welcome, dismissWelcome, signInSocial, signInCode, signOut, applyUser, refreshUser }),
    [user, initializing, offline, retry, signIn, signUp, welcome, dismissWelcome, signInSocial, signInCode, signOut, applyUser, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
