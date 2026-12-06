import { RequestHandler } from 'express';
import { env } from '../config/env';

/**
 * Browser clients send `X-Session-Cookie` (`1` = admin/warehouse panel, `web` = shop).
 * For them the refresh token is moved out of API responses into an HttpOnly
 * cookie and read back from it on refresh/logout, so XSS can't grab a 30-day
 * session. Mobile apps don't send the header and are unaffected.
 */
export const REFRESH_COOKIE = 'bingoor_rt';
/** Separate cookie per client so a shop login doesn't replace an admin session in the same browser. */
const COOKIE_BY_CLIENT = new Map<string, string>([['1', REFRESH_COOKIE], ['web', 'bingoor_rt_web']]);
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export const sessionCookie: RequestHandler = (req, res, next) => {
  const cookieName = COOKIE_BY_CLIENT.get(req.get('x-session-cookie') ?? '');
  if (!cookieName) return next();

  const cookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/api/v1',
  };

  // Refresh / logout: take the token from the cookie when the body has none.
  const fromCookie = readCookie(req.headers.cookie, cookieName);
  const body = (req.body ?? {}) as { refreshToken?: unknown };
  if (fromCookie && req.method === 'POST' && /\/auth\/(refresh|logout)$/.test(req.path) && typeof body.refreshToken !== 'string') {
    req.body = { ...body, refreshToken: fromCookie };
  }
  if (req.method === 'POST' && /\/auth\/logout$/.test(req.path)) res.clearCookie(cookieName, cookieOptions);

  const json = res.json.bind(res);
  res.json = (payload?: unknown) => {
    const data = (payload as { data?: { refreshToken?: unknown } } | undefined)?.data;
    if (data && typeof data === 'object' && typeof data.refreshToken === 'string') {
      res.cookie(cookieName, data.refreshToken, { ...cookieOptions, maxAge: MAX_AGE_MS });
      const { refreshToken: _hidden, ...rest } = data;
      return json({ ...(payload as object), data: rest });
    }
    return json(payload);
  };
  next();
};
