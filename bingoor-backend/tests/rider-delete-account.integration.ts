import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { User } from '../src/models/User';
import { Order } from '../src/models/Order';
import { WalletTxn } from '../src/models/WalletTxn';
import { Settings } from '../src/models/Settings';
import { signAccessToken } from '../src/utils/jwt';

/*
 * Delivery partners can delete their own account from the app, but not while
 * anything is still owed: a parcel on the way, COD cash, or wallet money.
 */
test('a delivery partner deletes their account only once nothing is owed', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    await Settings.create({ key: 'global' });
    const rider = await User.create({ name: 'Ravi', phone: '9876500001', password: 'rider-password', role: 'rider', payout: { upi: 'ravi@upi' } });
    const auth = { authorization: `Bearer ${signAccessToken(String(rider._id), 'rider')}`, 'content-type': 'application/json' };
    const del = async (password: string) => {
      const r = await fetch(`${base}/rider/me/delete`, { method: 'POST', headers: auth, body: JSON.stringify({ password }) });
      return { status: r.status, message: ((await r.json()) as { message?: string }).message ?? '' };
    };
    const order = (extra: Record<string, unknown>) =>
      Order.collection.insertOne({
        orderNumber: `BIN-${Math.random()}`, user: new Types.ObjectId(), shop: new Types.ObjectId(), rider: rider._id,
        paymentMethod: 'cod', items: [], subtotal: 250, deliveryFee: 0, discount: 0, total: 250, statusHistory: [],
        createdAt: new Date(), updatedAt: new Date(), ...extra,
      });

    assert.equal((await del('wrong')).status, 401);

    const onWay = await order({ status: 'out_for_delivery' });
    let r = await del('rider-password');
    assert.equal(r.status, 409);
    assert.match(r.message, /order to deliver/);

    await Order.updateOne({ _id: onWay.insertedId }, { $set: { status: 'delivered', codSettled: false } });
    r = await del('rider-password');
    assert.equal(r.status, 409);
    assert.match(r.message, /COD cash of Rs 250/);

    await Order.updateOne({ _id: onWay.insertedId }, { $set: { codSettled: true } });
    await WalletTxn.create({ rider: rider._id, kind: 'earning', amount: 40 });
    r = await del('rider-password');
    assert.equal(r.status, 409);
    assert.match(r.message, /wallet balance of Rs 40/);

    await WalletTxn.create({ rider: rider._id, kind: 'withdrawal', amount: 40, status: 'paid', method: 'upi' });
    r = await del('rider-password');
    assert.equal(r.status, 200, r.message);

    const gone = await User.findById(rider._id).lean();
    assert.equal(gone?.isActive, false);
    assert.equal(gone?.name, 'Deleted delivery partner');
    assert.equal(gone?.payout, undefined, 'bank / UPI details are removed');
    assert.notEqual(gone?.phone, '9876500001');
    assert.equal(await Order.countDocuments({ rider: rider._id }), 1, 'past orders stay for the books');

    // The old session no longer works.
    assert.equal((await fetch(`${base}/rider/me`, { headers: auth })).status, 401);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
