import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { Category } from '../src/models/Category';
import { User } from '../src/models/User';
import { signAccessToken } from '../src/utils/jwt';

test('special order numbers and the sliding category message follow the admin switches', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const admin = await User.create({ name: 'Admin', phone: '9000000003', password: 'test-password', role: 'admin' });
    const auth = { 'content-type': 'application/json', authorization: `Bearer ${signAccessToken(String(admin._id), 'admin')}` };
    const patch = (body: unknown) => fetch(`${base}/admin/settings`, { method: 'PATCH', headers: auth, body: JSON.stringify(body) });
    const pub = async () => ((await (await fetch(`${base}/settings/public`)).json()) as { data: any }).data;

    const grocery = await Category.create({ name: 'Grocery & Kitchen', level: 1 });
    const atta = await Category.create({ name: 'Atta, Dal', level: 2, parent: grocery._id });
    const rice = await Category.create({ name: 'All Rice', level: 3, parent: atta._id });
    const snacks = await Category.create({ name: 'Snacks', level: 1 });

    await fetch(`${base}/admin/settings`, { headers: auth });
    let s = await pub();
    assert.equal(s.specialOrder, null);
    assert.equal(s.specialSlide, null);

    // Numbers saved but switched off: nothing shows.
    assert.equal((await patch({ specialOrder: { callNumber: '1234567897', whatsappNumber: '+91 98765 43210' } })).status, 200);
    s = await pub();
    assert.equal(s.specialOrder, null);

    // Lines on.
    assert.equal((await patch({ specialOrder: { enabled: true } })).status, 200);
    s = await pub();
    assert.deepEqual(s.specialOrder, { callNumber: '1234567897', whatsappNumber: '+91 98765 43210' });
    assert.equal(s.specialSlide, null);

    // Slide on for Grocery only: its children and grandchildren are included, Snacks is not.
    const res = await patch({ specialOrder: { slideEnabled: true, slideIntervalSeconds: 120, slideCategories: [String(grocery._id)] } });
    assert.equal(res.status, 200);
    const view = ((await res.json()) as { data: any }).data;
    assert.equal(view.specialOrder.slideCategories[0].name, 'Grocery & Kitchen');
    // the other fields were kept by the partial update
    assert.equal(view.specialOrder.callNumber, '1234567897');
    s = await pub();
    assert.equal(s.specialSlide.intervalSeconds, 120);
    assert.equal(s.specialSlide.message, 'For special order call at');
    const ids = new Set(s.specialSlide.categoryIds);
    assert.ok(ids.has(String(grocery._id)) && ids.has(String(atta._id)) && ids.has(String(rice._id)));
    assert.ok(!ids.has(String(snacks._id)));
    assert.deepEqual(new Set(s.specialSlide.categorySlugs), new Set([grocery.slug, atta.slug, rice.slug]));

    // Bad input is refused.
    assert.equal((await patch({ specialOrder: { callNumber: 'call me' } })).status, 400);
    assert.equal((await patch({ specialOrder: { slideIntervalSeconds: 1 } })).status, 400);

    // Both numbers cleared: nothing shows even when switched on.
    assert.equal((await patch({ specialOrder: { callNumber: '', whatsappNumber: '' } })).status, 200);
    s = await pub();
    assert.equal(s.specialOrder, null);
    assert.equal(s.specialSlide, null);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
