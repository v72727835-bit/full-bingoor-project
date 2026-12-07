"use client";

import React, { createContext, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import { api, getErrorMessage, refreshTokens, setSessionExpiredHandler, tokens } from '../api/client';
import { AdminUser } from '../types';

interface AuthApi {
  user: AdminUser | null;
  loading: boolean;
  /** Throws an Error with `twoFactor: true` when the account needs its authenticator code. */
  login: (identifier: string, password: string, asSeller?: boolean, code?: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthApi | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setSessionExpiredHandler(() => setUser(null));
    // profile is cached for the UI; the real session is the refresh cookie,
    // exchanged for a new access token on reload
    let cancelled = false;
    const cached = tokens.user as AdminUser | null;
    if (!cached) {
      setLoading(false);
    } else {
      void refreshTokens().then((access) => {
        if (cancelled) return;
        if (access) setUser(cached);
        else tokens.clear();
        setLoading(false);
      });
    }
    return () => {
      cancelled = true;
      setSessionExpiredHandler(null);
    };
  }, []);

  const login = async (identifier: string, password: string, asSeller = false, code?: string) => {
    try {
      const body = { identifier, password, ...(code && !asSeller ? { code } : {}) };
      const { data } = await api.post(asSeller ? '/seller/auth/login' : '/admin/auth/login', body);
      tokens.save(data.data.accessToken, data.data.user);
      setUser(data.data.user);
    } catch (err) {
      const twoFactor = axios.isAxiosError(err) && (err.response?.data as { details?: { twoFactor?: boolean } } | undefined)?.details?.twoFactor === true;
      throw Object.assign(new Error(getErrorMessage(err)), { twoFactor });
    }
  };

  const logout = () => {
    // Ends this session on the server and clears the refresh cookie.
    if (tokens.access) void api.post('/auth/logout', {}).catch(() => undefined);
    tokens.clear();
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
