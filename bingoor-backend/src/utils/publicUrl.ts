import type { Request } from 'express';

/** Hosts only reachable over plain http (laptop, Android emulator, LAN). */
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|0\.0\.0\.0)(:\d+)?$/i;

/**
 * Origin for links we hand out (uploads, invoices). The proxy doesn't always
 * send X-Forwarded-Proto, so images got saved as http:// and Android won't load
 * those. Public hosts are always https.
 */
export function publicOrigin(req: Request): string {
  const host = req.get('host') ?? '';
  const forwarded = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = LOCAL_HOST.test(host) ? forwarded || req.protocol : 'https';
  return `${proto}://${host}`;
}

/** http://(*.)bingoor.com links in stored data, e.g. older uploads. */
const HTTP_BINGOOR = /http:\/\/((?:[a-z0-9-]+\.)*bingoor\.com)(?=[/"?#:]|$)/gi;

/** Rewrites our own http links to https inside any JSON-able value. */
export function upgradeOwnLinks<T>(body: T): T {
  if (body === undefined || body === null) return body;
  const text = JSON.stringify(body);
  if (!text || !text.includes('http://')) return body;
  HTTP_BINGOOR.lastIndex = 0;
  if (!HTTP_BINGOOR.test(text)) return body;
  return JSON.parse(text.replace(HTTP_BINGOOR, 'https://$1')) as T;
}
