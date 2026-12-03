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
import { parcelWeightKg } from '../src/services/shiprocket.service';
import { signAccessToken } from '../src/utils/jwt';

/* The admin types a product's weight; it is saved, shown on the product page and sent to the courier. */
test('product weight (admin only, from 500 g) and the per-product delivery charge after 30 km', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const admin = await User.create({ name: 'A', phone: '9000000000', password: 'test-password', role: 'admin' });
    const shop = await Shop.create({ name: 'W', owner: admin._id, location: { type: 'Point', coordinates: [75.8, 26.8] } });
    const parent = await Category.create({ name: 'Grocery', level: 1 });
    const sub = await Category.create({ name: 'Atta, Dal', parent: parent._id, level: 2 });
    const cat = await Category.create({ name: 'Atta', parent: sub._id, level: 3 });
    const h = { authorization: `Bearer ${signAccessToken(String(admin._id), 'admin')}`, 'content-type': 'application/json' };
    const r = await fetch(`${base}/admin/products`, { method: 'POST', headers: h, body: JSON.stringify({ shop: String(shop._id), category: String(cat._id), name: 'Aashirvaad Atta', price: 250, mrp: 280, unit: '5 kg', weightGrams: 5100, stock: 5 }) });
    assert.ok(r.status === 201 || r.status === 200, await r.text());
    const p = await Product.findOne({ name: 'Aashirvaad Atta' }).lean();
    assert.equal(p?.weightGrams, 5100);
    // Customers never see the weight (nor the long-distance charge).
    const page = ((await (await fetch(`${base}/products/${p!.slug}`)).json()) as any).data;
    assert.equal(page.weightGrams, undefined);
    assert.equal(page.farDeliveryCharge, undefined);
    // Weight starts from 500 g; blank clears it.
    const low = await fetch(`${base}/admin/products/${p!._id}`, { method: 'PATCH', headers: h, body: JSON.stringify({ weightGrams: 300 }) });
    assert.equal(low.status, 400, 'under 500 g is refused');
    await fetch(`${base}/admin/products/${p!._id}`, { method: 'PATCH', headers: h, body: JSON.stringify({ weightGrams: null, farDeliveryCharge: 80 }) });
    const cleared = await Product.findById(p!._id).lean();
    assert.equal(cleared?.weightGrams ?? null, null);
    assert.equal(cleared?.farDeliveryCharge, 80);
    await Product.updateOne({ _id: p!._id }, { $set: { weightGrams: 5100 } });
    const tea = await Product.create({ name: 'Tea', shop: shop._id, category: cat._id, price: 10, mrp: 12, stock: 5, weightGrams: 250 });
    const noWeight = await Product.create({ name: 'Soap', shop: shop._id, category: cat._id, price: 10, mrp: 12, stock: 5 });
    // 2 x 5.1 kg + 2 x 0.25 kg = 10.7 kg.
    assert.equal(await parcelWeightKg([{ product: p!._id, quantity: 2 }, { product: tea._id, quantity: 2 }]), 10.7);
    // A product without a weight adds the old flat 0.5 kg once; nothing weighed at all = 0.5 kg.
    assert.equal(await parcelWeightKg([{ product: tea._id, quantity: 1 }, { product: noWeight._id, quantity: 3 }]), 0.75);
    assert.equal(await parcelWeightKg([{ product: noWeight._id, quantity: 1 }]), 0.5);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
