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
import { Cart } from '../src/models/Cart';
import { Order } from '../src/models/Order';
import { Settings } from '../src/models/Settings';
import { signAccessToken } from '../src/utils/jwt';

/*
 * Client's screenshot: after 30 km, a product with Rs 50 delivery charge, quantity 3. The cart bill and the
 * order must both charge 50 x 3 = Rs 150 (never 100, never "free delivery"), right after the quantity changes.
 */
test('past 30 km the cart bill charges the per-piece delivery charge for every piece, same as the order', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    await Settings.create({ key: 'global', pricing: { handlingFee: 2, bands: [{ upToKm: 30, minOrder: 0, freeAbove: 199, fee: 39, nextDay: false, redOrder: false, days: 0 }], beyondDays: 3, beyondMinOrder: 0, beyondFee: 100, beyondCodDisabled: false } });
    const owner = await User.create({ name: 'Owner', phone: '9000000000', password: 'test-password', role: 'seller' });
    const shop = await Shop.create({ name: 'WH', owner: owner._id, deliveryRadiusKm: 500, isOpen: true, location: { type: 'Point', coordinates: [75.8, 26.8] } });
    const cat = await Category.create({ name: 'Grocery' });
    const tea = await Product.create({ name: 'tea', unit: '1 pc', shop: shop._id, category: cat._id, price: 35, mrp: 566, stock: 50, farDeliveryCharge: 50 });
    // About 45 km north of the warehouse.
    const u = await User.create({ name: 'C', phone: '9000000001', password: 'test-password', role: 'customer', addresses: [
      { label: 'home', name: 'C', phone: '9000000001', line1: '1', city: 'Jaipur', state: 'Rajasthan', pincode: '302020', location: { lat: 26.8 + 45 / 111, lng: 75.8 }, isDefault: true },
    ] });
    const h = { authorization: `Bearer ${signAccessToken(String(u._id), 'customer')}`, 'content-type': 'application/json' };
    const addressId = String(u.addresses[0]._id);
    await Cart.create({ user: u._id, items: [{ product: tea._id, quantity: 2 }] });
    const quote = async () => ((await (await fetch(`${base}/cart/quote?addressId=${addressId}`, { headers: h })).json()) as { data: { subtotal: number; deliveryFee: number; addForFree: number; total: number; longDistance: boolean } }).data;

    let q = await quote();
    assert.deepEqual([q.longDistance, q.subtotal, q.deliveryFee, q.total], [true, 70, 100, 172], '2 pieces: 50 x 2');
    await fetch(`${base}/cart/items/${String(tea._id)}`, { method: 'PATCH', headers: h, body: JSON.stringify({ quantity: 3 }) });
    q = await quote();
    assert.deepEqual([q.subtotal, q.deliveryFee, q.addForFree, q.total], [105, 150, 0, 257], '3 pieces: 50 x 3 = 150, never free');

    const placed = await fetch(`${base}/orders`, { method: 'POST', headers: h, body: JSON.stringify({ addressId, paymentMethod: 'cod' }) });
    assert.equal(placed.status, 201, await placed.clone().text());
    const order = await Order.findOne({ user: u._id }).lean();
    assert.equal(order?.deliveryFee, 150, 'the order charges the same 150');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
