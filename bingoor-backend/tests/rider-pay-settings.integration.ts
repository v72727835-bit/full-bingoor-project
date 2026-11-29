import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { User } from '../src/models/User';
import { Settings } from '../src/models/Settings';
import { loadSettings } from '../src/services/settings.service';
import { earningFor, payRules } from '../src/services/riderPay.service';
import { signAccessToken } from '../src/utils/jwt';

/* The admin's "Each km beyond the last band" must save, come back, and change what a long run pays. */
test('admin rider pay: each km beyond the last band is saved and used', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    await Settings.create({ key: 'global' });
    const admin = await User.create({ name: 'Admin', phone: '9000000000', password: 'test-password', role: 'admin' });
    const h = { 'content-type': 'application/json', authorization: `Bearer ${signAccessToken(String(admin._id), 'admin')}` };
    const patch = async (riderPay: Record<string, unknown>) => {
      const r = await fetch(`${base}/admin/settings`, { method: 'PATCH', headers: h, body: JSON.stringify({ riderPay }) });
      return { status: r.status, body: (await r.json()) as any };
    };
    const res = await patch({ enabled: true, baseFare: 10, slabs: [{ maxKm: 2, pay: 15 }, { maxKm: 5, pay: 25 }, { maxKm: 10, pay: 40 }], perKmBeyond: 8, minPerOrder: 15, minWithdraw: 100 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.riderPay.perKmBeyond, 8, 'saved and returned');
    const rules = payRules((await loadSettings()).settings);
    assert.equal(rules.perKmBeyond, 8);
    // 14 km: base 10 + last band 40 + 4 km x 8 = 82.
    assert.equal(earningFor(14, rules), 82);
    // Raising it changes the pay at once (the settings cache is dropped on save).
    await patch({ perKmBeyond: 12 });
    assert.equal(earningFor(14, payRules((await loadSettings()).settings)), 98);
    // No bands at all: every km is paid at the each-km rate (base 10 + 14 km x 5 = 80), not the default bands.
    await patch({ slabs: [], perKmBeyond: 5 });
    const flat = payRules((await loadSettings()).settings);
    assert.deepEqual(flat.slabs, []);
    assert.equal(earningFor(14, flat), 80);
    assert.equal(earningFor(1, flat), 15, 'never below the minimum per order');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
