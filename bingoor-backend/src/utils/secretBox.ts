import crypto from 'crypto';
import { env } from '../config/env';

/**
 * Encrypt admin-saved keys so a db dump alone doesn't leak them.
 *
 * Key comes from ENCRYPTION_SECRET so rotating the JWT refresh secret doesn't
 * lock us out. Without it we use the legacy key (from JWT_REFRESH_SECRET).
 * open() tries the current key then the legacy one, so old secrets still
 * decrypt after ENCRYPTION_SECRET is added. No migration needed.
 */
const legacyKey = () => crypto.createHash('sha256').update(`integrations:${env.JWT_REFRESH_SECRET}`).digest();
const currentKey = () =>
  env.ENCRYPTION_SECRET
    ? crypto.createHash('sha256').update(`integrations:${env.ENCRYPTION_SECRET}`).digest()
    : legacyKey();

export function seal(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', currentKey(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function open(sealed: string): string {
  const [iv, tag, data] = sealed.split('.').map((p) => Buffer.from(p, 'base64'));
  // current key, plus the legacy one if different
  const keys = [currentKey()];
  if (env.ENCRYPTION_SECRET) keys.push(legacyKey());
  let lastErr: unknown;
  for (const k of keys) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', k, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}
