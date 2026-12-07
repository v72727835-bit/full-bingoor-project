import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { User } from '../src/models/User';
import { Settings } from '../src/models/Settings';
import { currentStep, totpCode } from '../src/utils/totp';

// Admin two-step login: setup, the code at sign-in, one use per code, and switching it off.
test('admin two-step login with an authenticator code', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  let ip = 0;
  const post = async (path: string, body: unknown, token?: string) => {
    const r = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.1.0.${++ip}`, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    return { status: r.status, body: (await r.json()) as { message?: string; details?: { twoFactor?: boolean }; data?: Record<string, unknown> } };
  };
  try {
    await Settings.create({ key: 'global' });
    await User.create({ name: 'Boss', phone: '9876500000', email: 'boss@bingoor.com', password: 'admin-password', role: 'admin' });
    const login = (code?: string) => post('/admin/auth/login', { identifier: 'boss@bingoor.com', password: 'admin-password', ...(code ? { code } : {}) });

    const first = await login();
    assert.equal(first.status, 200, 'no code needed before it is switched on');
    const token = first.body.data!.accessToken as string;

    assert.equal((await post('/admin/me/2fa/start', { password: 'wrong' }, token)).status, 401);
    const start = await post('/admin/me/2fa/start', { password: 'admin-password' }, token);
    assert.equal(start.status, 200);
    const secret = start.body.data!.secret as string;
    assert.match(start.body.data!.otpauthUrl as string, /^otpauth:\/\/totp\//);
    assert.match(start.body.data!.qrSvg as string, /^<svg/);
    const saved = await User.findOne({ role: 'admin' }).select('+twoFactorPending').lean();
    assert.ok(saved!.twoFactorPending && !saved!.twoFactorPending.includes(secret), 'stored sealed, not as typed');

    assert.equal((await post('/admin/me/2fa/enable', { code: '000000' }, token)).status, 400);
    const step = currentStep();
    assert.equal((await post('/admin/me/2fa/enable', { code: totpCode(secret, step) }, token)).status, 200);

    const asked = await login();
    assert.equal(asked.status, 401);
    assert.equal(asked.body.details?.twoFactor, true);
    assert.equal((await login('123456')).body.details?.twoFactor, true);

    // The code used to switch it on cannot be used again; the next one works once.
    assert.equal((await login(totpCode(secret, step))).status, 401);
    const next = totpCode(secret, step + 1);
    const inside = await login(next);
    assert.equal(inside.status, 200);
    assert.equal(inside.body.data!.user && (inside.body.data!.user as Record<string, unknown>).twoFactorSecret, undefined, 'secret never sent');
    assert.equal((await login(next)).status, 401, 'a code works only once');

    const me = await fetch(`${base}/admin/me`, { headers: { authorization: `Bearer ${inside.body.data!.accessToken}` } });
    assert.equal(((await me.json()) as { data: { twoFactorEnabled?: boolean } }).data.twoFactorEnabled, true);

    // Switching off needs the password and a fresh code.
    const tokenB = inside.body.data!.accessToken as string;
    assert.equal((await post('/admin/me/2fa/disable', { password: 'admin-password', code: '111111' }, tokenB)).status, 400);
    await User.updateOne({ role: 'admin' }, { $set: { twoFactorLastStep: step - 5 } });
    assert.equal((await post('/admin/me/2fa/disable', { password: 'admin-password', code: totpCode(secret, currentStep()) }, tokenB)).status, 200);
    assert.equal((await login()).status, 200, 'password alone again');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
