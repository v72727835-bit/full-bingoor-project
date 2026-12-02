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
import { Order } from '../src/models/Order';
import { signAccessToken } from '../src/utils/jwt';

/* The app asks the customer to rate a delivered order until every product in it has been rated. */
test('a delivered, unrated order is offered for rating until rated', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const u = await User.create({ name: 'C', phone: '9000000001', password: 'test-password', role: 'customer' });
    const shop = await Shop.create({ name: 'W', owner: u._id, location: { type: 'Point', coordinates: [75.8, 26.8] } });
    const cat = await Category.create({ name: 'Tea' });
    const tea = await Product.create({ name: 'Tea', shop: shop._id, category: cat._id, price: 10, mrp: 12, stock: 5 });
    const h = { authorization: `Bearer ${signAccessToken(String(u._id), 'customer')}`, 'content-type': 'application/json' };
    const toRate = async () => ((await (await fetch(`${base}/orders/to-rate`, { headers: h })).json()) as any).data;
    const mk = (status: string) => Order.collection.insertOne({
      orderNumber: `BIN${status}`, checkoutId: status, user: u._id, shop: shop._id, status, paymentMethod: 'cod',
      items: [{ product: tea._id, name: 'Tea', price: 10, quantity: 1, lineTotal: 10 }], subtotal: 10, deliveryFee: 0, discount: 0, total: 10,
      address: { name: 'C', phone: '9', line1: 'x', city: 'x', state: 'x', pincode: '1' }, statusHistory: [], createdAt: new Date(), updatedAt: new Date(),
      ...(status === 'delivered' ? { deliveredAt: new Date() } : {}),
    });
    await mk('placed');
    assert.equal(await toRate(), null, 'nothing delivered yet');
    await mk('delivered');
    const o = await toRate();
    assert.equal(o.orderNumber, 'BINdelivered');
    assert.equal(o.items[0].name, 'Tea');
    const r = await fetch(`${base}/products/${tea._id}/reviews`, { method: 'PUT', headers: h, body: JSON.stringify({ rating: 5 }) });
    assert.equal(r.status, 201, await r.text());
    assert.equal(await toRate(), null, 'rated: not asked again');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
