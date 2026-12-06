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
import { Settings } from '../src/models/Settings';
import { signAccessToken } from '../src/utils/jwt';

/*
 * PDF1: a cart line asking for more than the warehouse has left (9 bottles, 5 in stock) dropped out of the
 * bill - checkout showed To pay Rs 41 and "add Rs 299 more". The line is brought down to the stock instead,
 * both when the cart moves to a smaller warehouse and for a cart already saved that way.
 */
test('a cart line above the stock is priced at the stock, never dropped from the bill', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const user = await User.create({ name: 'Buyer', phone: '9876543210', password: 'test-password', role: 'customer' });
    const a = await Shop.create({ name: 'Sanganer', owner: user._id, deliveryRadiusKm: 50, location: { type: 'Point', coordinates: [75.762102, 26.807791] } });
    const b = await Shop.create({ name: 'pk', owner: user._id, deliveryRadiusKm: 50, location: { type: 'Point', coordinates: [75.750683, 26.879537] } });
    const category = await Category.create({ name: 'Hair' });
    await Settings.create({ key: 'global' });
    const pa = await Product.create({ name: 'Hair Oil', unit: '100 ml', shop: a._id, category: category._id, price: 35, mrp: 40, stock: 100 });
    const pb = await Product.create({ name: 'Hair Oil', unit: '100 ml', shop: b._id, category: category._id, price: 35, mrp: 40, stock: 5 });
    const auth = { authorization: `Bearer ${signAccessToken(String(user._id), 'customer')}` };
    const quote = async () => ((await (await fetch(`${base}/cart/quote?slot=instant&lat=26.88&lng=75.75`, { headers: auth })).json()) as { data: { subtotal: number } }).data;

    // Saved that way by the old code: already at the small warehouse, 9 asked.
    await Cart.create({ user: user._id, items: [{ product: pb._id, quantity: 9 }] });
    assert.equal((await quote()).subtotal, 175, '5 in stock x Rs 35, not Rs 0');
    assert.equal((await Cart.findOne({ user: user._id }).lean())!.items[0].quantity, 5, 'the saved cart is repaired');

    // Moving from the big warehouse to the small one keeps as many as it has.
    await Cart.updateOne({ user: user._id }, { $set: { items: [{ product: pa._id, quantity: 9 }] } });
    assert.equal((await quote()).subtotal, 175);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
