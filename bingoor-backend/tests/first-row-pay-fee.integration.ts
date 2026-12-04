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
 * The client's flow: 1-9 km, minimum Rs 199, 50 cart points needed. A customer buys Rs 50 of something; a
 * 50-point product is added for them (Rs 50 more): Rs 100 with the points complete. Under Rs 199 they can still
 * order in this nearest row by paying the delivery fee. Further away (9-15 km) the minimum is strict.
 */
test('every row needs its minimum; then short points are filled by the auto-added product', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const row = (upToKm: number, minOrder: number, points: number) => ({ upToKm, minOrder, freeAbove: minOrder, fee: 39, nextDay: false, redOrder: false, points, deliveryText: '19 minutes', days: 0 });
    await Settings.create({
      key: 'global',
      cartPoints: { enabled: true, target: 50, suggestions: [] },
      pricing: { handlingFee: 2, bands: [row(1, 0, 0), row(9, 199, 50), row(15, 999, 50)], beyondDays: 3 },
    });
    const owner = await User.create({ name: 'Owner', phone: '9000000000', password: 'test-password', role: 'seller' });
    // Warehouse at the origin; customers about 3 km and about 12 km north of it.
    const shop = await Shop.create({ name: 'WH', owner: owner._id, deliveryRadiusKm: 100, isOpen: true, location: { type: 'Point', coordinates: [75.8, 26.8] } });
    const cat = await Category.create({ name: 'Grocery' });
    const biscuit = await Product.create({ name: 'Biscuit', shop: shop._id, category: cat._id, price: 50, mrp: 55, stock: 50 });
    const topUp = await Product.create({ name: 'Points pack', shop: shop._id, category: cat._id, price: 50, mrp: 60, stock: 50, points: 50, cartFeatured: true, weightGrams: 1000 });
    const smallPts = await Product.create({ name: 'Small points', shop: shop._id, category: cat._id, price: 10, mrp: 12, stock: 50, points: 20, cartFeatured: true });

    const customer = async (phone: string, kmNorth: number) => {
      const u = await User.create({ name: 'C', phone, password: 'test-password', role: 'customer', addresses: [
        { label: 'home', name: 'C', phone, line1: '1', city: 'Jaipur', state: 'Rajasthan', pincode: '302020', location: { lat: 26.8 + kmNorth / 111, lng: 75.8 }, isDefault: true },
      ] });
      await Cart.create({ user: u._id, items: [{ product: biscuit._id, quantity: 1 }] });
      return { u, auth: { authorization: `Bearer ${signAccessToken(String(u._id), 'customer')}`, 'content-type': 'application/json' }, addressId: String(u.addresses[0]._id) };
    };
    const getJson = async (path: string, headers: Record<string, string>) => ((await (await fetch(base + path, { headers })).json()) as any).data;
    const place = (c: { auth: Record<string, string>; addressId: string }) =>
      fetch(`${base}/orders`, { method: 'POST', headers: c.auth, body: JSON.stringify({ addressId: c.addressId, paymentMethod: 'cod' }) });

    /* ---- 3 km: the 1-9 km row (the very first row, up to 1 km, never needs points) ---- */
    // Rs 50, under the Rs 199 minimum: the minimum must be reached first, in this row too.
    const small = await customer('9000000003', 3);
    const sq = await getJson(`/cart/quote?addressId=${small.addressId}`, small.auth);
    assert.deepEqual([sq.subtotal, sq.meetsMinOrder, sq.belowMinPaysFee], [50, false, false]);
    const smallOrder = await place(small);
    assert.equal(smallOrder.status, 409, 'under the minimum: refused');

    // Rs 200 (4 x Rs 50): the minimum is reached, so now the 50 points are needed.
    const near = await customer('9000000001', 3);
    await fetch(`${base}/cart/items/${String(biscuit._id)}`, { method: 'PATCH', headers: near.auth, body: JSON.stringify({ quantity: 4 }) });
    let cart = await getJson('/cart', near.auth);
    assert.equal(cart.points.met, false);
    assert.ok([String(topUp._id), String(smallPts._id)].includes(cart.points.autoAddId));
    // Whichever is picked, the quantity offered completes the points in one go (50 x 1, or 20 x 3).
    const picked = cart.points.autoAddId === String(topUp._id) ? 50 : 20;
    assert.ok(picked * cart.points.autoAddQty >= 50, 'the offered quantity completes the points');
    const refused = await place(near);
    assert.equal(refused.status, 409, 'minimum reached but points short');
    // Pressing Proceed adds the points product (here: the 50-point pack), then the order goes.
    await fetch(`${base}/cart/items`, { method: 'POST', headers: near.auth, body: JSON.stringify({ productId: String(topUp._id), quantity: 1 }) });
    cart = await getJson('/cart', near.auth);
    assert.equal(cart.points.met, true);
    const q = await getJson(`/cart/quote?addressId=${near.addressId}`, near.auth);
    assert.deepEqual([q.subtotal, q.meetsMinOrder, q.belowMinPaysFee, q.deliveryFee, q.total], [250, true, false, 0, 252]);
    const ok = await place(near);
    assert.equal(ok.status, 201, await ok.clone().text());
    const order = await Order.findOne({ user: near.u._id }).lean();
    assert.equal(order?.total, 252);
    // The weight is copied onto the order for the admin (1 kg pack; the biscuits have none)...
    assert.equal(order?.totalWeightGrams, 1000);
    assert.equal(order?.items.find((i) => i.name === 'Points pack')?.weightGrams, 1000);
    // ...but the customer's own order list never shows it.
    const mine = await getJson('/orders', near.auth);
    assert.equal(mine[0].totalWeightGrams, undefined);
    assert.ok(mine[0].items.every((i: { weightGrams?: number }) => i.weightGrams === undefined));

    /* ---- 12 km: the 2nd row is strict ---- */
    const far = await customer('9000000002', 12);
    await fetch(`${base}/cart/items`, { method: 'POST', headers: far.auth, body: JSON.stringify({ productId: String(topUp._id), quantity: 1 }) });
    const fq = await getJson(`/cart/quote?addressId=${far.addressId}`, far.auth);
    assert.deepEqual([fq.minOrder, fq.meetsMinOrder, fq.belowMinPaysFee], [999, false, false]);
    const blocked = await place(far);
    assert.equal(blocked.status, 409);
    const bb = (await blocked.json()) as any;
    const reasons = (bb.errors ?? bb.details ?? []).map((p: { reason: string }) => p.reason);
    assert.deepEqual(reasons, ['min_order_999']);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
