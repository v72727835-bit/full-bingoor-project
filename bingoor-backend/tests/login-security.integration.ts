import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { User } from '../src/models/User';
import { Settings } from '../src/models/Settings';

/*
 * Security: ten wrong passwords lock an account for 15 minutes (even the right password is refused),
 * a new password ends the lock, and the website gets its refresh token only as an HttpOnly cookie of
 * its own - never in the answer body, and never under the admin panel's cookie name.
 */
test('login lockout and the website session cookie', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  // Each call comes from a new address, so the per-IP limit stays out of the way of the per-account one.
  let ip = 0;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.${Math.floor(++ip / 250)}.${ip % 250}`, ...headers },
      body: JSON.stringify(body),
    });
  try {
    await Settings.create({ key: 'global' });
    const user = await User.create({ name: 'Buyer', phone: '9876543210', password: 'right-password', role: 'customer' });

    // Website sign-in: the refresh token is a cookie only.
    const web = await post('/auth/login', { identifier: '9876543210', password: 'right-password' }, { 'x-session-cookie': 'web' });
    assert.equal(web.status, 200);
    const webBody = (await web.json()) as { data: { accessToken?: string; refreshToken?: string; user?: { failedLogins?: unknown } } };
    assert.ok(webBody.data.accessToken);
    assert.equal(webBody.data.refreshToken, undefined, 'no refresh token for page scripts');
    const cookie = web.headers.get('set-cookie') ?? '';
    assert.match(cookie, /^bingoor_rt_web=/);
    assert.match(cookie, /HttpOnly/i);

    // The cookie alone refreshes the session.
    const refreshed = await post('/auth/refresh', {}, { 'x-session-cookie': 'web', cookie: cookie.split(';')[0] });
    assert.equal(refreshed.status, 200);
    assert.match(refreshed.headers.get('set-cookie') ?? '', /^bingoor_rt_web=/);
    // The admin panel's cookie is not touched by the shop.
    assert.equal(await (await post('/auth/refresh', {}, { 'x-session-cookie': '1', cookie: cookie.split(';')[0] })).status, 400);

    // Phone apps (no header) still get the token in the body.
    const appLogin = (await (await post('/auth/login', { identifier: '9876543210', password: 'right-password' })).json()) as { data: { refreshToken?: string } };
    assert.ok(appLogin.data.refreshToken);

    // Nine wrong passwords: still 401, then the tenth locks the account.
    for (let i = 0; i < 9; i++) assert.equal((await post('/auth/login', { identifier: '9876543210', password: `wrong-${i}` })).status, 401);
    assert.equal((await post('/auth/login', { identifier: '9876543210', password: 'wrong-last' })).status, 429);
    const locked = await post('/auth/login', { identifier: '9876543210', password: 'right-password' });
    assert.equal(locked.status, 429, 'the right password waits for the lock to end');
    assert.match(((await locked.json()) as { message: string }).message, /locked/);

    // A new password ends the lock; a right password resets the count.
    const fresh = await User.findById(user._id).select('+password');
    fresh!.password = 'new-password';
    await fresh!.save();
    assert.equal((await post('/auth/login', { identifier: '9876543210', password: 'new-password' })).status, 200);
    const after = await User.findById(user._id).lean();
    assert.equal(after!.lockUntil, undefined);
    assert.equal(after!.failedLogins, undefined);

    // An unknown number answers like a wrong password, and locks the same way.
    for (let i = 0; i < 9; i++) assert.equal((await post('/auth/login', { identifier: '9000000000', password: `x-${i}` })).status, 401);
    assert.equal((await post('/auth/login', { identifier: '9000000000', password: 'x-last' })).status, 429);

    // Parallel guesses cannot get past the limit: of 15 at once, at most 10 are checked.
    const burst = await Promise.all(Array.from({ length: 15 }, (_, i) => post('/auth/login', { identifier: '9876543210', password: `burst-${i}` })));
    assert.ok(burst.filter((r) => r.status === 429).length >= 5);

    // A browser with no cookie left logs out without signing the phone apps out.
    await User.updateOne({ _id: user._id }, { $unset: { lockUntil: 1, failedLogins: 1 } });
    const phone = (await (await post('/auth/login', { identifier: '9876543210', password: 'new-password' })).json()) as { data: { accessToken: string; refreshToken: string } };
    const out = await post('/auth/logout', {}, { 'x-session-cookie': 'web', authorization: `Bearer ${phone.data.accessToken}` });
    assert.equal(out.status, 200);
    assert.equal((await post('/auth/refresh', { refreshToken: phone.data.refreshToken })).status, 200, 'the phone session survives');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
