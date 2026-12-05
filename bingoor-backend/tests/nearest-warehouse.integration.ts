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
 * Varanasi scenario the user hit: two warehouses both cover the customer, each
 * stocks the same product, each has its own rider. The order must reach the
 * NEAREST warehouse (so its rider's bell rings), not always the same one.
 */
test('the customer is served by the nearest warehouse, so the order goes to its rider', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    // The customer lives near the second warehouse (Mansarovar), far from the first (Sanganer).
    const here = { lat: 25.32, lng: 82.98 };
    const owner = await User.create({ name: 'Owner', phone: '9000000000', password: 'test-password', role: 'seller' });
    const sanganer = await Shop.create({ name: 'Sanganer', owner: owner._id, deliveryRadiusKm: 25, location: { type: 'Point', coordinates: [82.90, 25.26] } }); // ~9 km away
    const mansarovar = await Shop.create({ name: 'Mansarovar', owner: owner._id, deliveryRadiusKm: 25, location: { type: 'Point', coordinates: [82.985, 25.322] } }); // ~0.6 km away
    const category = await Category.create({ name: 'Dairy' });
    await Settings.create({ key: 'global' });
    // The same item sits in both warehouses, both in stock.
    const milkFar = await Product.create({ name: 'Amul Milk', shop: sanganer._id, category: category._id, price: 30, mrp: 32, stock: 50, soldCount: 999 });
    await Product.create({ name: 'Amul Milk', shop: mansarovar._id, category: category._id, price: 30, mrp: 32, stock: 50, soldCount: 1 });

    const buyer = await User.create({ name: 'Buyer', phone: '9876543210', password: 'test-password', role: 'customer', addresses: [
      { label: 'home', name: 'Buyer', phone: '9876543210', line1: 'Near', city: 'Varanasi', state: 'Uttar Pradesh', pincode: '221002', location: here },
    ] });
    const auth = { authorization: `Bearer ${signAccessToken(String(buyer._id), 'customer')}` };
    const addressId = String(buyer.addresses[0]._id);

    // The listing at the customer's location shows only the nearest warehouse's stock,
    // even though the far warehouse's copy is far more popular (soldCount 999 vs 1).
    const list = (await (await fetch(`${base}/products?lat=${here.lat}&lng=${here.lng}`, { headers: auth })).json()) as { data: { _id: string; name: string; shop: { _id: string; name: string } }[] };
    assert.ok(list.data.length > 0, 'the customer sees products');
    for (const card of list.data) {
      assert.equal(card.shop.name, 'Mansarovar', `every product is from the nearest warehouse (got ${card.shop.name})`);
    }
    assert.notEqual(list.data.find((c) => c.name === 'Amul Milk')?._id, String(milkFar._id), 'not the far warehouse copy');
    const shown = list.data.find((c) => c.name === 'Amul Milk')!;

    // An order for it reaches the nearest warehouse, whose rider is the one near the customer.
    await Cart.create({ user: buyer._id, items: [{ product: shown._id, quantity: 7 }] });
    const res = await fetch(`${base}/orders`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ addressId, paymentMethod: 'cod' }) });
    assert.equal(res.status, 201, await res.clone().text());
    const order = await Order.findOne({ user: buyer._id }).lean();
    assert.equal(String(order?.shop), String(mansarovar._id), 'the order went to the nearest warehouse (Mansarovar), not the far one');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});

/*
 * The basket holds the FAR warehouse's copy (added while the customer was elsewhere). The order must still
 * go to the warehouse the customer is shown now, and the rider is routed via that warehouse until pickup.
 */
test('a basket from another warehouse is moved to the shown warehouse; rider picks up there', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const here = { lat: 25.32, lng: 82.98 };
    const owner = await User.create({ name: 'Owner', phone: '9000000000', password: 'test-password', role: 'seller' });
    const far = await Shop.create({ name: 'Sanganer', owner: owner._id, deliveryRadiusKm: 25, location: { type: 'Point', coordinates: [82.90, 25.26] } });
    const near = await Shop.create({ name: 'Mansarovar', owner: owner._id, deliveryRadiusKm: 25, location: { type: 'Point', coordinates: [82.985, 25.322] } });
    const category = await Category.create({ name: 'Dairy' });
    await Settings.create({ key: 'global' });
    const milkFar = await Product.create({ name: 'Amul Milk', unit: '1 L', shop: far._id, category: category._id, price: 30, mrp: 32, stock: 50 });
    const milkNear = await Product.create({ name: 'Amul Milk', unit: '1 L', shop: near._id, category: category._id, price: 30, mrp: 32, stock: 50 });
    const buyer = await User.create({ name: 'Buyer', phone: '9876543210', password: 'test-password', role: 'customer', addresses: [
      { label: 'home', name: 'Buyer', phone: '9876543210', line1: 'Near', city: 'Varanasi', state: 'Uttar Pradesh', pincode: '221002', location: here, isDefault: true },
    ] });
    const auth = { authorization: `Bearer ${signAccessToken(String(buyer._id), 'customer')}` };
    await Cart.create({ user: buyer._id, items: [{ product: milkFar._id, quantity: 7 }] });

    // Opening the cart already swaps the line to the shown (nearest) warehouse's copy.
    const cart = await fetch(`${base}/cart`, { headers: auth });
    assert.equal(cart.status, 200, await cart.clone().text());
    const saved = await Cart.findOne({ user: buyer._id }).lean();
    assert.equal(String(saved?.items[0].product), String(milkNear._id), 'cart line now from Mansarovar');
    assert.equal(saved?.items[0].quantity, 7);

    // Even if it slipped back, placing the order moves it again.
    await Cart.updateOne({ user: buyer._id }, { $set: { 'items.0.product': milkFar._id } });
    const res = await fetch(`${base}/orders`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ addressId: String(buyer.addresses[0]._id), paymentMethod: 'cod' }) });
    assert.equal(res.status, 201, await res.clone().text());
    const order = await Order.findOne({ user: buyer._id }).lean();
    assert.equal(String(order?.shop), String(near._id), 'order goes to the warehouse the customer was shown');

    // The rider is away; nothing is picked up until they reach that warehouse.
    const rider = await User.create({ name: 'Rider', phone: '9111111111', password: 'test-password', role: 'rider' });
    await Order.updateOne({ _id: order!._id }, { $set: { rider: rider._id, status: 'out_for_delivery' } });
    const rAuth = { authorization: `Bearer ${signAccessToken(String(rider._id), 'rider')}`, 'content-type': 'application/json' };
    let loc = await fetch(`${base}/rider/location`, { method: 'POST', headers: rAuth, body: JSON.stringify({ lat: 25.26, lng: 82.90 }) });
    assert.equal(loc.status, 200, await loc.clone().text());
    assert.equal((await Order.findById(order!._id).lean())?.pickedUpAt, undefined, 'at the OTHER warehouse: not a pickup');
    loc = await fetch(`${base}/rider/location`, { method: 'POST', headers: rAuth, body: JSON.stringify({ lat: 25.3221, lng: 82.9851 }) });
    assert.equal(loc.status, 200);
    assert.ok((await Order.findById(order!._id).lean())?.pickedUpAt, 'at the order warehouse: picked up');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});

/*
 * Warehouse A (2 km from the customer) gets the order. A's rider stands next to warehouse B (20 km away).
 * A's rider must see only warehouse A on the order; B's rider must not see or take the order at all.
 */
test("only the order warehouse's rider sees it, and only that warehouse is shown", { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const here = { lat: 25.32, lng: 82.98 };
    const owner = await User.create({ name: 'Owner', phone: '9000000000', password: 'test-password', role: 'seller' });
    const a = await Shop.create({ name: 'Warehouse A', owner: owner._id, deliveryRadiusKm: 25, location: { type: 'Point', coordinates: [82.995, 25.335] } }); // ~2 km
    const b = await Shop.create({ name: 'Warehouse B', owner: owner._id, deliveryRadiusKm: 25, location: { type: 'Point', coordinates: [82.80, 25.30] } }); // ~20 km
    const category = await Category.create({ name: 'Dairy' });
    await Settings.create({ key: 'global' });
    const milkA = await Product.create({ name: 'Amul Milk', unit: '1 L', shop: a._id, category: category._id, price: 30, mrp: 32, stock: 50 });
    await Product.create({ name: 'Amul Milk', unit: '1 L', shop: b._id, category: category._id, price: 30, mrp: 32, stock: 50 });
    const buyer = await User.create({ name: 'Buyer', phone: '9876543210', password: 'test-password', role: 'customer', addresses: [
      { label: 'home', name: 'Buyer', phone: '9876543210', line1: 'Near', city: 'Varanasi', state: 'Uttar Pradesh', pincode: '221002', location: here, isDefault: true },
    ] });
    const auth = { authorization: `Bearer ${signAccessToken(String(buyer._id), 'customer')}` };
    await Cart.create({ user: buyer._id, items: [{ product: milkA._id, quantity: 7 }] });
    const placed = await fetch(`${base}/orders`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ addressId: String(buyer.addresses[0]._id), paymentMethod: 'cod' }) });
    assert.equal(placed.status, 201, await placed.clone().text());
    const order = (await Order.findOne({ user: buyer._id }).lean())!;
    assert.equal(String(order.shop), String(a._id), 'the order is for warehouse A');
    await Order.updateOne({ _id: order._id }, { $set: { status: 'ready_for_pickup' } });

    const riderA = await User.create({ name: 'Rider A', phone: '9111111111', password: 'test-password', role: 'rider', warehouse: a._id, warehouses: [a._id] });
    const riderB = await User.create({ name: 'Rider B', phone: '9222222222', password: 'test-password', role: 'rider', warehouse: b._id, warehouses: [b._id] });
    const head = (id: unknown) => ({ authorization: `Bearer ${signAccessToken(String(id), 'rider')}`, 'content-type': 'application/json' });
    type Row = { _id: string; shop?: { name: string; location?: { coordinates: [number, number] } } };
    const list = async (id: unknown) => ((await (await fetch(`${base}/rider/orders`, { headers: head(id) })).json()) as { data: Row[] }).data;

    // Rider B never sees it and cannot take it.
    assert.equal((await list(riderB._id)).some((o) => o._id === String(order._id)), false, "B's rider does not see A's order");
    assert.equal((await fetch(`${base}/rider/orders/${order._id}/accept`, { method: 'POST', headers: head(riderB._id) })).status, 409, "B's rider cannot accept it");

    // Rider A, standing at warehouse B, sees it with warehouse A only (name and pin).
    await fetch(`${base}/rider/location`, { method: 'POST', headers: head(riderA._id), body: JSON.stringify({ lat: 25.30, lng: 82.80 }) });
    const seen = (await list(riderA._id)).find((o) => o._id === String(order._id));
    assert.ok(seen, "A's rider sees the order");
    assert.equal(seen!.shop?.name, 'Warehouse A');
    assert.deepEqual(seen!.shop?.location?.coordinates, [82.995, 25.335], 'pickup pin is warehouse A');
    const took = await fetch(`${base}/rider/orders/${order._id}/accept`, { method: 'POST', headers: head(riderA._id) });
    assert.equal(took.status, 200, await took.clone().text());
    assert.equal(((await took.json()) as { data: Row }).data.shop?.name, 'Warehouse A');

    // Standing at B is not a pickup; only reaching A is.
    await fetch(`${base}/rider/location`, { method: 'POST', headers: head(riderA._id), body: JSON.stringify({ lat: 25.30, lng: 82.80 }) });
    assert.equal((await Order.findById(order._id).lean())?.pickedUpAt, undefined, 'near B: not picked up');
    await fetch(`${base}/rider/location`, { method: 'POST', headers: head(riderA._id), body: JSON.stringify({ lat: 25.3351, lng: 82.9951 }) });
    assert.ok((await Order.findById(order._id).lean())?.pickedUpAt, 'at A: picked up');
    assert.equal((await list(riderB._id)).some((o) => o._id === String(order._id)), false, 'still hidden from B');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});

/*
 * The user's example: the customer's nearest warehouse is NEAR (2 km). FAR (9 km) is the one next to the rider.
 * The item exists only at FAR, so the basket (and the order's stock) stays with FAR. The rider must still be
 * shown, and navigated to, the customer's nearest warehouse (NEAR) - for "Navigate to warehouse" and
 * "Navigate to customer" alike - and only NEAR's riders get the order.
 */
test("the rider is always sent to the customer's nearest warehouse, even when the stock came from another", { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const here = { lat: 25.32, lng: 82.98 };
    const owner = await User.create({ name: 'Owner', phone: '9000000000', password: 'test-password', role: 'seller' });
    const near = await Shop.create({ name: 'Near', owner: owner._id, deliveryRadiusKm: 25, location: { type: 'Point', coordinates: [82.995, 25.335] } }); // ~2 km
    const far = await Shop.create({ name: 'Far', owner: owner._id, deliveryRadiusKm: 25, location: { type: 'Point', coordinates: [82.90, 25.26] } }); // ~9 km
    const category = await Category.create({ name: 'Dairy' });
    await Settings.create({ key: 'global' });
    const onlyFar = await Product.create({ name: 'Paneer', unit: '200 g', shop: far._id, category: category._id, price: 90, mrp: 95, stock: 50 });
    const buyer = await User.create({ name: 'Buyer', phone: '9876543210', password: 'test-password', role: 'customer', addresses: [
      { label: 'home', name: 'Buyer', phone: '9876543210', line1: 'Near', city: 'Varanasi', state: 'Uttar Pradesh', pincode: '221002', location: here, isDefault: true },
    ] });
    const auth = { authorization: `Bearer ${signAccessToken(String(buyer._id), 'customer')}` };
    await Cart.create({ user: buyer._id, items: [{ product: onlyFar._id, quantity: 5 }] });
    const placed = await fetch(`${base}/orders`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ addressId: String(buyer.addresses[0]._id), paymentMethod: 'cod' }) });
    assert.equal(placed.status, 201, await placed.clone().text());
    const order = (await Order.findOne({ user: buyer._id }).lean())!;
    assert.equal(String(order.shop), String(far._id), 'the stock is from Far (Near does not have it)');
    assert.equal(String(order.pickupShop), String(near._id), "but the rider's warehouse is the customer's nearest: Near");
    await Order.updateOne({ _id: order._id }, { $set: { status: 'ready_for_pickup' } });

    const riderNear = await User.create({ name: 'Rider Near', phone: '9111111111', password: 'test-password', role: 'rider', warehouse: near._id, warehouses: [near._id] });
    const riderFar = await User.create({ name: 'Rider Far', phone: '9222222222', password: 'test-password', role: 'rider', warehouse: far._id, warehouses: [far._id] });
    const head = (id: unknown) => ({ authorization: `Bearer ${signAccessToken(String(id), 'rider')}`, 'content-type': 'application/json' });
    type Row = { _id: string; shop?: { name: string; location?: { coordinates: [number, number] } } };
    const list = async (id: unknown) => ((await (await fetch(`${base}/rider/orders`, { headers: head(id) })).json()) as { data: Row[] }).data;

    assert.equal((await list(riderFar._id)).some((o) => o._id === String(order._id)), false, "Far's rider does not get it");
    assert.equal((await fetch(`${base}/rider/orders/${order._id}/accept`, { method: 'POST', headers: head(riderFar._id) })).status, 409);

    // Near's rider, standing next to Far, sees Near (name + pin) and is sent there.
    const seen = (await list(riderNear._id)).find((o) => o._id === String(order._id));
    assert.ok(seen, "Near's rider sees the order");
    assert.equal(seen!.shop?.name, 'Near');
    assert.deepEqual(seen!.shop?.location?.coordinates, [82.995, 25.335]);
    const took = await fetch(`${base}/rider/orders/${order._id}/accept`, { method: 'POST', headers: head(riderNear._id) });
    assert.equal(took.status, 200, await took.clone().text());
    assert.equal(((await took.json()) as { data: Row }).data.shop?.name, 'Near');
    const active = (await list(riderNear._id)).find((o) => o._id === String(order._id));
    assert.equal(active!.shop?.name, 'Near', 'after accepting, still Near');

    // Standing at Far is not the pickup; reaching Near is.
    await fetch(`${base}/rider/location`, { method: 'POST', headers: head(riderNear._id), body: JSON.stringify({ lat: 25.26, lng: 82.90 }) });
    assert.equal((await Order.findById(order._id).lean())?.pickedUpAt, undefined, 'at Far: not picked up');
    await fetch(`${base}/rider/location`, { method: 'POST', headers: head(riderNear._id), body: JSON.stringify({ lat: 25.3351, lng: 82.9951 }) });
    assert.ok((await Order.findById(order._id).lean())?.pickedUpAt, 'at Near: picked up');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
