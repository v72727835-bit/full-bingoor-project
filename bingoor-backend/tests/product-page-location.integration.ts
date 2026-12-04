import './env';
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { Category } from '../src/models/Category';
import { Product } from '../src/models/Product';
import { Settings } from '../src/models/Settings';
import { clearRoadCache } from '../src/services/roadDistance.service';

/*
 * A product (and category) page opened with the customer's location: lat/lng arrive as text in the URL and
 * used to crash the road-distance lookup ("Something went wrong"). They must work, and a bad point is ignored.
 */
test('product and category pages open with a location, by road', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  const originalFetch = globalThis.fetch;
  process.env.ROAD_DISTANCE_MODE = 'road';
  process.env.GOOGLE_DIRECTIONS_API_KEY = 'test-key';
  clearRoadCache();
  mock.method(globalThis, 'fetch', async (url: any, options: any) =>
    String(url).startsWith('https://maps.googleapis.com/')
      ? new Response(JSON.stringify({ status: 'OK', routes: [{ legs: [{ distance: { value: 4900 } }] }] }), { status: 200 })
      : originalFetch(url, options));
  try {
    const o = await User.create({ name: 'O', phone: '9000000000', password: 'test-password', role: 'seller' });
    const shop = await Shop.create({ name: 'W', owner: o._id, deliveryRadiusKm: 100, isOpen: true, location: { type: 'Point', coordinates: [75.77, 26.85] } });
    await Shop.init();
    const parent = await Category.create({ name: 'Grocery', level: 1 });
    const cat = await Category.create({ name: 'Tea', parent: parent._id, level: 2 });
    await Settings.create({ key: 'global' });
    const p = await Product.create({ name: 'tea', shop: shop._id, category: cat._id, price: 10, mrp: 12, stock: 5 });
    await Product.create({ name: 'green tea', shop: shop._id, category: cat._id, price: 20, mrp: 22, stock: 5 });

    const get = async (path: string) => {
      const r = await originalFetch(base + path);
      return { status: r.status, body: (await r.json()) as any };
    };
    const page = await get(`/products/${p.slug}?lat=26.88&lng=75.75`);
    assert.equal(page.status, 200, JSON.stringify(page.body));
    assert.equal(page.body.data.name, 'tea');
    assert.equal(page.body.data.deliveryText, '19 minute delivery', "the admin's time for 4.9 km");
    // A bad or half location is ignored, never an error.
    assert.equal((await get(`/products/${p.slug}?lat=abc&lng=75.75`)).status, 200);
    assert.equal((await get(`/products/${p.slug}?lat=26.88`)).status, 200);
    // The category pages take the same location.
    assert.equal((await get(`/categories/${cat.slug}?lat=26.88&lng=75.75`)).status, 200);
    assert.equal((await get(`/categories/tree?lat=26.88&lng=75.75`)).status, 200);
  } finally {
    process.env.ROAD_DISTANCE_MODE = 'straight';
    delete process.env.GOOGLE_DIRECTIONS_API_KEY;
    mock.restoreAll();
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
