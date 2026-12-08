import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { Category } from '../src/models/Category';
import { Product } from '../src/models/Product';
import { Settings } from '../src/models/Settings';
import { signAccessToken } from '../src/utils/jwt';

/*
 * Saved items showed "Notify me" on every product: the wishlist sent no inStock
 * flag, so the app read each one as sold out. It now sends the listing card.
 */
test('saved items keep their real stock', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const user = await User.create({ name: 'Buyer', phone: '9876543210', password: 'test-password', role: 'customer' });
    const shop = await Shop.create({ name: 'Sanganer', owner: user._id, deliveryRadiusKm: 50, location: { type: 'Point', coordinates: [75.76, 26.8] } });
    const category = await Category.create({ name: 'Tea' });
    await Settings.create({ key: 'global' });
    const tea = await Product.create({ name: 'Tata Agni Tea', unit: '500 g', shop: shop._id, category: category._id, price: 49, mrp: 121, stock: 20 });
    const soap = await Product.create({ name: 'No 1 Soap', unit: '5 pc', shop: shop._id, category: category._id, price: 69, mrp: 500, stock: 0 });
    const auth = { authorization: `Bearer ${signAccessToken(String(user._id), 'customer')}` };

    for (const p of [tea, soap]) {
      assert.equal((await fetch(`${base}/me/wishlist/${p._id}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: '{}' })).status, 200);
    }
    const res = (await (await fetch(`${base}/me/wishlist`, { headers: auth })).json()) as { data: { name: string; inStock: boolean; stock: number }[] };
    assert.deepEqual(res.data.map((p) => [p.name, p.inStock]), [['Tata Agni Tea', true], ['No 1 Soap', false]]);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
