import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quoteDelivery, quoteCart } from '../src/services/pricing.service';

/* The admin's own table (as the client entered it): every value - time, minimum, fees - comes from these rows. */
const settings = {
  twoHourCharge: { enabled: false, amount: 0 },
  deliverySlots: [{ key: 'instant' as const, label: '19 minutes', enabled: true }],
  pricing: {
    handlingFee: 2,
    bands: [
      { upToKm: 9, minOrder: 199, freeAbove: 199, fee: 39, nextDay: false, redOrder: false, deliveryText: '19 minutes', days: 0 },
      { upToKm: 15, minOrder: 999, freeAbove: 999, fee: 39, nextDay: false, redOrder: true, points: 70, deliveryText: '19 minutes', days: 0 },
      { upToKm: 25, minOrder: 699, freeAbove: 699, fee: 39, nextDay: true, redOrder: false, deliveryText: 'Next day delivery', days: 1 },
      { upToKm: 30, minOrder: 1199, freeAbove: 1199, fee: 39, nextDay: true, redOrder: false, deliveryText: 'Next day delivery', days: 1 },
      // A row the admin added later: 30-40 km.
      { upToKm: 40, minOrder: 1500, freeAbove: 2000, fee: 59, nextDay: true, redOrder: false, deliveryText: '2 days delivery', days: 2 },
    ],
    beyondDays: 4,
    beyondDeliveryText: '4 to 5 days',
    beyondMinOrder: 2500,
    beyondCodDisabled: true,
    beyondCodMessage: 'x',
  },
} as any;
const q = (km: number | null, subtotal = 0) => quoteDelivery(settings, { subtotal, distanceKm: km, slot: 'instant' });

test('each distance range shows the time the admin typed for its row', () => {
  for (const [km, text, days] of [
    [1, '19 minutes', 0], [9, '19 minutes', 0], [9.1, '19 minutes', 0], [15, '19 minutes', 0],
    [15.2, 'Next day delivery', 1], [25, 'Next day delivery', 1], [30, 'Next day delivery', 1],
    [31, '2 days delivery', 2], [40, '2 days delivery', 2], [41, '4 to 5 days', 4],
  ] as const) {
    assert.equal(q(km).deliveryText, text, `${km} km`);
    assert.equal(q(km).days, days, `${km} km days`);
  }
});

test('each row has its own minimum, free-delivery amount, fee and red order', () => {
  assert.deepEqual([q(5).minOrder, q(5).freeAbove, q(5).baseDeliveryFee, q(5).redOrder], [199, 199, 39, false]);
  assert.deepEqual([q(12).minOrder, q(12).freeAbove, q(12).redOrder], [999, 999, true]);
  assert.deepEqual([q(20).minOrder, q(20).freeAbove], [699, 699]);
  assert.deepEqual([q(28).minOrder, q(28).freeAbove], [1199, 1199]);
  assert.deepEqual([q(35).minOrder, q(35).freeAbove, q(35).baseDeliveryFee, q(35).longDistance], [1500, 2000, 59, false]);
  assert.deepEqual([q(60).minOrder, q(60).longDistance, q(60).codAllowed], [2500, true, false]);
});

test('1st row only: under the minimum the order still goes, with the delivery fee charged', () => {
  // Rs 100 at 5 km (minimum 199): allowed, Rs 39 delivery + Rs 2 handling.
  const small = q(5, 100);
  assert.equal(small.meetsMinOrder, true);
  assert.equal(small.belowMinPaysFee, true);
  assert.equal(small.deliveryFee, 39);
  assert.equal(small.total, 141);
  // Reaching 199 there makes delivery free.
  assert.deepEqual([q(5, 199).deliveryFee, q(5, 199).belowMinPaysFee], [0, false]);
  // Any other row is strict: Rs 500 at 12 km (minimum 999) cannot be ordered.
  assert.deepEqual([q(12, 500).meetsMinOrder, q(12, 500).belowMinPaysFee], [false, false]);
  assert.equal(q(20, 600).meetsMinOrder, false);
  assert.equal(q(20, 699).meetsMinOrder, true);
  assert.equal(q(60, 1000).meetsMinOrder, false, 'long distance is strict too');
  // A whole basket is judged the same way.
  assert.equal(quoteCart(settings, { groups: [{ subtotal: 60, distanceKm: 3 }, { subtotal: 40, distanceKm: 4 }], slot: 'instant' }).belowMinPaysFee, true);
});

test('rows saved before the time column keep their old promise', () => {
  const old = { ...settings, pricing: { ...settings.pricing, bands: settings.pricing.bands.map(({ deliveryText: _t, days: _d, ...b }: any) => b) } };
  const o = (km: number) => quoteDelivery(old, { subtotal: 0, distanceKm: km, slot: 'instant' });
  assert.deepEqual([o(5).deliveryText, o(15).deliveryText, o(20).deliveryText], ['19 minutes', '19 minutes', 'Next day delivery']);
});

test('the admin form saves rows nearest first and refuses two rows ending at the same km', async () => {
  const { adminSettingsBody } = await import('../src/validators/schemas');
  const row = (upToKm: number) => ({ upToKm, minOrder: 199, freeAbove: 199, fee: 39, deliveryText: '19 minutes', days: 0 });
  const ok = adminSettingsBody.parse({ pricing: { bands: [row(30), row(9), row(15)] } }) as any;
  assert.deepEqual(ok.pricing.bands.map((b: { upToKm: number }) => b.upToKm), [9, 15, 30]);
  assert.equal(ok.pricing.bands[0].deliveryText, '19 minutes');
  assert.throws(() => adminSettingsBody.parse({ pricing: { bands: [row(9), row(9)] } }), /same km/);
});
