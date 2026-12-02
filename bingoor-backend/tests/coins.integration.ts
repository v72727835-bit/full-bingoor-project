import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { Order } from '../src/models/Order';
import { Settings } from '../src/models/Settings';
import { CoinTxn } from '../src/models/CoinTxn';
import { moveOrderStatus } from '../src/services/orderFlow.service';
import { signAccessToken } from '../src/utils/jwt';

/* Gold coins: welcome 50, friend 100, friend's first delivered order 100, every own delivered order 50 - each exactly once. */
test('referral coins and shopping coins are paid once each', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  await CoinTxn.syncIndexes();
  await User.syncIndexes();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    await Settings.create({ key: 'global' });
    const anu = await User.create({ name: 'Anu', phone: '9000000001', password: 'test-password', role: 'customer' });
    const bob = await User.create({ name: 'Bob', phone: '9000000002', password: 'test-password', role: 'customer' });
    const owner = await User.create({ name: 'Owner', phone: '9000000009', password: 'test-password', role: 'seller' });
    const shop = await Shop.create({ name: 'WH', owner: owner._id, location: { type: 'Point', coordinates: [75.8, 26.8] } });
    const h = (u: { _id: unknown }) => ({ 'content-type': 'application/json', authorization: `Bearer ${signAccessToken(String(u._id), 'customer')}` });
    const get = async (u: { _id: unknown }) => ((await (await fetch(`${base}/coins`, { headers: h(u) })).json()) as any).data;
    const use = async (u: { _id: unknown }, code: string) => {
      const r = await fetch(`${base}/coins/referral`, { method: 'POST', headers: h(u), body: JSON.stringify({ code }) });
      return { status: r.status, body: (await r.json()) as any };
    };
    const deliver = async (u: { _id: unknown }, n: string) => {
      const o = await Order.collection.insertOne({
        orderNumber: n, checkoutId: n, user: u._id, shop: shop._id, status: 'out_for_delivery', paymentMethod: 'cod', items: [], subtotal: 100, deliveryFee: 0, discount: 0, total: 100,
        address: { name: 'x', phone: '9', line1: 'x', city: 'x', state: 'x', pincode: '1' }, statusHistory: [], createdAt: new Date(), updatedAt: new Date(),
      });
      await moveOrderStatus(String(o.insertedId), 'delivered', undefined, 'admin');
      return o.insertedId;
    };

    // Everyone gets a personal code, the same every time.
    const a = await get(anu);
    assert.match(a.code, /^[A-HJ-NP-Z2-9]{7}$/);
    assert.equal((await get(anu)).code, a.code);
    assert.equal(a.balance, 0);
    assert.deepEqual([a.rules.signupCoins, a.rules.referrerCoins, a.rules.firstOrderCoins, a.rules.orderCoins], [50, 100, 100, 50]);

    // Bob enters Anu's code (typed any way): Bob +50, Anu +100. Not twice, not his own, not a wrong one.
    const ok1 = await use(bob, ` ${a.code.toLowerCase()} `);
    assert.equal(ok1.status, 200, JSON.stringify(ok1.body));
    assert.deepEqual([ok1.body.data.coins, ok1.body.data.balance], [50, 50]);
    assert.equal((await get(anu)).balance, 100);
    assert.equal((await use(bob, a.code)).status, 409, 'only once');
    assert.equal((await use(anu, (await get(anu)).code)).status, 400, 'not your own code');
    assert.equal((await use(anu, 'ZZZZZZZ')).status, 404, 'unknown code');
    assert.equal((await get(anu)).referred, 1);

    // Bob's FIRST delivered order: Bob +50 shopping, Anu +100 first-order bonus. His second: only Bob +50.
    const first = await deliver(bob, 'BG-1');
    assert.equal((await get(bob)).balance, 100);
    assert.equal((await get(anu)).balance, 200);
    await deliver(bob, 'BG-2');
    assert.equal((await get(bob)).balance, 150);
    assert.equal((await get(anu)).balance, 200, 'only the first order pays the friend');
    // Delivering the same order again pays nothing more.
    const { awardOrderCoins } = await import('../src/services/coins.service');
    await awardOrderCoins(first);
    assert.equal((await get(bob)).balance, 150);

    // The coin rain: Anu has not opened her account since her code was used and Bob shopped - 200 coins rain once.
    assert.equal((await get(anu)).unseen, 200);
    assert.equal((await fetch(`${base}/coins/seen`, { method: 'POST', headers: h(anu) })).status, 200);
    assert.equal((await get(anu)).unseen, 0, 'shown once');
    // She sees her friend and what referrals have earned her.
    const mine = await get(anu);
    assert.deepEqual([mine.referralCoins, mine.friends.length, mine.friends[0].name, mine.friends[0].shopped], [200, 1, 'Bob', true]);

    // A checkout that is cancelled gives its shopping coins back.
    const before = (await get(bob)).balance;
    const extraId = await deliver(bob, 'BG-3');
    assert.equal((await get(bob)).balance, before + 50);
    await Order.updateOne({ _id: extraId }, { $set: { status: 'cancelled' } });
    const { revokeCheckoutCoins } = await import('../src/services/coins.service');
    await revokeCheckoutCoins(extraId);
    assert.equal((await get(bob)).balance, before, 'taken back');

    // The admin sees who used whose code, with phone numbers.
    const admin = await User.create({ name: 'Admin', phone: '9000000000', password: 'test-password', role: 'admin' });
    const list = ((await (await fetch(`${base}/admin/referrals`, { headers: { authorization: `Bearer ${signAccessToken(String(admin._id), 'admin')}` } })).json()) as any).data;
    assert.equal(list.length, 1);
    assert.deepEqual([list[0].phone, list[0].referrer.phone, list[0].firstOrderBonusPaid], ['9000000002', '9000000001', true]);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
