import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { clearCatalogCache } from '../src/middleware/cache';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { Settings } from '../src/models/Settings';

/*
 * The header and the pin card show the delivery time the admin typed for the customer's distance row
 * (warehouse -> customer). Rows and their times are the admin's, not fixed km in the code.
 */
test('the header and pin card show the delivery time of the admin row for that distance', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const owner = await User.create({ name: 'Owner', phone: '9000000000', password: 'test-password', role: 'seller' });
    await Shop.create({ name: 'Sanganer', owner: owner._id, deliveryRadiusKm: 1000, isOpen: true, location: { type: 'Point', coordinates: [75.773166, 26.814162] } });
    await Shop.init();
    const row = (upToKm: number, minOrder: number, deliveryText: string, days: number) => ({ upToKm, minOrder, freeAbove: minOrder, fee: 39, nextDay: days > 0, redOrder: false, deliveryText, days });
    await Settings.create({
      key: 'global',
      deliverySlots: [{ key: 'instant', label: 'Delivery go', enabled: true }],
      pricing: {
        handlingFee: 2,
        bands: [row(9, 199, '19 minutes', 0), row(15, 999, '25 minutes', 0), row(25, 699, 'Next day delivery', 1), row(30, 1199, 'Next day by 9 PM', 1), row(40, 1500, '2 days delivery', 2)],
        beyondDays: 3,
        beyondDeliveryText: '3 to 4 days',
      },
    });

    const home = async (kmNorth: number | null) => {
      const q = kmNorth === null ? '' : `?lat=${26.814162 + kmNorth / 111}&lng=75.773166`;
      return ((await (await fetch(`${base}/home${q}`)).json()) as { data: { deliveryDays: number; deliveryText: string; serviceable: boolean } }).data;
    };
    const pin = async (kmNorth: number) =>
      ((await (await fetch(`${base}/coverage?lat=${26.814162 + kmNorth / 111}&lng=75.773166`)).json()) as { data: { nearest: { deliveryText: string; minOrder: number; deliveryDays: number } } }).data.nearest;

    for (const [km, text, days, min] of [
      [3, 'Delivery go', 0, 199], [8, 'Delivery go', 0, 199], [12, 'Delivery go', 0, 999], [20, 'Next day delivery', 1, 699],
      [28, 'Next day by 9 PM', 1, 1199], [35, '2 days delivery', 2, 1500], [60, '3 to 4 days', 3, 199],
    ] as const) {
      const h = await home(km);
      assert.equal(h.deliveryText, text, `${km} km header`);
      assert.equal(h.deliveryDays, days, `${km} km days`);
      assert.equal(h.serviceable, true);
      const p = await pin(km);
      assert.equal(p.deliveryText, text, `${km} km pin card`);
      assert.equal(p.minOrder, min, `${km} km minimum`);
    }
    // Same-day rows show the admin's 1st delivery time box; no location yet: the nearest row's (same day).
    assert.equal((await home(null)).deliveryText, 'Delivery go');

    // The admin changes that box to "2 hour delivery": the header follows at once.
    await Settings.updateOne({ key: 'global' }, { $set: { 'deliverySlots.0.label': '2 hour delivery' } });
    clearCatalogCache();
    assert.equal((await home(3)).deliveryText, '2 hour delivery');
    assert.equal((await home(20)).deliveryText, 'Next day delivery', 'next-day rows keep their own text');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
