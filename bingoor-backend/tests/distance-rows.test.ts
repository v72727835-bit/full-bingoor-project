import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quoteDelivery, quoteCart } from '../src/services/pricing.service';

/* The admin's own table (as the client entered it): every value - time, minimum, fees - comes from these rows. */
const settings = {
  twoHourCharge: { enabled: false, amount: 0 },
  // The admin's 1st delivery time box: what every same-day row shows.
  deliverySlots: [{ key: 'instant' as const, label: '19 minute delivery', enabled: true }],
  pricing: {
    handlingFee: 2,
    bands: [
      // The client's table (PDF): minimum, delivery fee, free delivery above, points.
      { upToKm: 9, minOrder: 199, freeAbove: 199, fee: 39, nextDay: false, redOrder: false, points: 0, deliveryText: '', days: 0 },
      { upToKm: 15, minOrder: 299, freeAbove: 999, fee: 70, nextDay: false, redOrder: true, points: 70, deliveryText: '', days: 0 },
      { upToKm: 25, minOrder: 599, freeAbove: 699, fee: 100, nextDay: true, redOrder: false, points: 150, deliveryText: 'Next day delivery', days: 1 },
      { upToKm: 30, minOrder: 699, freeAbove: 1199, fee: 150, nextDay: true, redOrder: false, points: 180, deliveryText: 'Next day delivery', days: 1 },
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

test('same-day rows show the admin 1st delivery box; later rows their own text', () => {
  for (const [km, text, days] of [
    [1, '19 minute delivery', 0], [9, '19 minute delivery', 0], [9.1, '19 minute delivery', 0], [15, '19 minute delivery', 0],
    [15.2, 'Next day delivery', 1], [25, 'Next day delivery', 1], [30, 'Next day delivery', 1],
    [31, '2 days delivery', 2], [40, '2 days delivery', 2], [41, '4 to 5 days', 4],
  ] as const) {
    assert.equal(q(km).deliveryText, text, `${km} km`);
    assert.equal(q(km).days, days, `${km} km days`);
  }
  // The admin types "2 hour delivery" in that box: every same-day row shows it.
  const two = { ...settings, deliverySlots: [{ key: 'instant', label: '2 hour delivery', enabled: true }] };
  assert.equal(quoteDelivery(two, { subtotal: 0, distanceKm: 12, slot: 'instant' }).deliveryText, '2 hour delivery');
  assert.equal(quoteDelivery(two, { subtotal: 0, distanceKm: 20, slot: 'instant' }).deliveryText, 'Next day delivery');
});

test('each row has its own minimum, free-delivery amount, fee and red order (client table)', () => {
  assert.deepEqual([q(5).minOrder, q(5).baseDeliveryFee, q(5).freeAbove], [199, 39, 199]);
  assert.deepEqual([q(12).minOrder, q(12).baseDeliveryFee, q(12).freeAbove, q(12).redOrder], [299, 70, 999, true]);
  assert.deepEqual([q(20).minOrder, q(20).baseDeliveryFee, q(20).freeAbove], [599, 100, 699]);
  assert.deepEqual([q(28).minOrder, q(28).baseDeliveryFee, q(28).freeAbove], [699, 150, 1199]);
  assert.deepEqual([q(60).minOrder, q(60).longDistance, q(60).codAllowed], [2500, true, false]);
});

test('the minimum is required in every row; the delivery fee is paid until free delivery', () => {
  // 0-9 km: under Rs 199 the order cannot go (no pay-the-fee exception any more).
  assert.deepEqual([q(5, 150).meetsMinOrder, q(5, 150).belowMinPaysFee], [false, false]);
  assert.deepEqual([q(5, 199).meetsMinOrder, q(5, 199).deliveryFee], [true, 0]);
  // 9-15 km: Rs 299 minimum; Rs 70 fee until Rs 999.
  assert.equal(q(12, 250).meetsMinOrder, false);
  assert.deepEqual([q(12, 300).meetsMinOrder, q(12, 300).deliveryFee, q(12, 300).addForFree, q(12, 300).total], [true, 70, 699, 372]);
  assert.equal(q(12, 999).deliveryFee, 0);
  // 15-25 km: Rs 599 minimum, Rs 100 fee until Rs 699. 25-30 km: Rs 699 minimum, Rs 150 until Rs 1199.
  assert.deepEqual([q(20, 600).meetsMinOrder, q(20, 600).deliveryFee, q(20, 700).deliveryFee], [true, 100, 0]);
  assert.deepEqual([q(28, 698).meetsMinOrder, q(28, 700).deliveryFee, q(28, 1199).deliveryFee], [false, 150, 0]);
  assert.equal(quoteCart(settings, { groups: [{ subtotal: 60, distanceKm: 3 }, { subtotal: 40, distanceKm: 4 }], slot: 'instant' }).meetsMinOrder, false);
});

test('rows saved before the time column keep their old promise', () => {
  const old = { ...settings, pricing: { ...settings.pricing, bands: settings.pricing.bands.map(({ deliveryText: _t, days: _d, ...b }: any) => b) } };
  const o = (km: number) => quoteDelivery(old, { subtotal: 0, distanceKm: km, slot: 'instant' });
  assert.deepEqual([o(5).deliveryText, o(15).deliveryText, o(20).deliveryText], ['19 minute delivery', '19 minute delivery', 'Next day delivery']);
});

test('the admin form saves rows nearest first and refuses two rows ending at the same km', async () => {
  const { adminSettingsBody } = await import('../src/validators/schemas');
  const row = (upToKm: number) => ({ upToKm, minOrder: 199, freeAbove: 199, fee: 39, deliveryText: '19 minutes', days: 0 });
  const ok = adminSettingsBody.parse({ pricing: { bands: [row(30), row(9), row(15)] } }) as any;
  assert.deepEqual(ok.pricing.bands.map((b: { upToKm: number }) => b.upToKm), [9, 15, 30]);
  assert.equal(ok.pricing.bands[0].deliveryText, '19 minutes');
  assert.throws(() => adminSettingsBody.parse({ pricing: { bands: [row(9), row(9)] } }), /same km/);
});

test('after 30 km the delivery fee is the products own charges added up, always charged', () => {
  // 2 products: Rs 80 x 2 + Rs 40 x 1 = Rs 200 delivery, whatever the basket size.
  const far = quoteCart(settings, { groups: [{ subtotal: 3000, distanceKm: 60, farCharge: 160 }, { subtotal: 100, distanceKm: 60, farCharge: 40 }], slot: 'instant' });
  assert.deepEqual([far.longDistance, far.deliveryFee, far.addForFree, far.total], [true, 200, 0, 3302]);
  // No product with a charge: the old long-distance fee (here the last row's) still applies.
  const plain = quoteDelivery(settings, { subtotal: 100, distanceKm: 60, slot: 'instant' });
  assert.equal(plain.deliveryFee, 59);
  // Within 30 km the product charges are ignored: the row's fee rules.
  assert.equal(quoteDelivery(settings, { subtotal: 300, distanceKm: 12, slot: 'instant', farCharge: 500 }).deliveryFee, 70);
});

test('PDF: delivery time always in full words, and the first row never needs points', async () => {
  const { fullDeliveryText, pointsTarget, deliveryTextFor } = await import('../src/services/pricing.service');
  assert.equal(fullDeliveryText('19 min'), '19 minute delivery');
  assert.equal(fullDeliveryText('19 minutes'), '19 minute delivery');
  assert.equal(fullDeliveryText('2 hr'), '2 hour delivery');
  assert.equal(fullDeliveryText('Same day delivery'), 'Same day delivery');
  assert.equal(deliveryTextFor({ deliverySlots: [{ key: 'instant', label: '19 min', enabled: true }] } as never, 0), '19 minute delivery');
  const settings = { cartPoints: { enabled: true, target: 40 }, pricing: { bands: [
    { upToKm: 9, points: 50 }, { upToKm: 15, points: 70 }, { upToKm: 25, points: 150 }, { upToKm: 30, points: 180 },
  ] } } as never;
  assert.deepEqual([3, 12, 20, 28].map((km) => pointsTarget(settings, km)), [0, 70, 150, 180]);
});
