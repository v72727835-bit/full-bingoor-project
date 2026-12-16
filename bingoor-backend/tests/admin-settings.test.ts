import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Types } from 'mongoose';
import { Settings } from '../src/models/Settings';
import { adminSettingsBody, integrationsBody } from '../src/validators/schemas';

test('settings saved before newer fields existed come back with their defaults when not lean', () => {
  const doc = Settings.hydrate({ _id: new Types.ObjectId(), key: 'global', cartPoints: { enabled: false, target: 47, suggestions: [] } });
  const s = doc.toObject();
  assert.deepEqual(s.twoHourCharge, { enabled: false, amount: 0 });
  assert.equal(s.filters.length, 6);
  assert.equal(s.pricing.bands.length, 4);
  assert.equal(s.deliverySlots.length, 3);
});

test('social login ids must have the right shape', () => {
  assert.equal(integrationsBody.safeParse({ googleClientId: 'GOCSPX-abcdef' }).success, false);
  assert.equal(integrationsBody.safeParse({ facebookAppId: 'admin@bingoor.com' }).success, false);
  assert.equal(integrationsBody.safeParse({ googleClientId: '123-abc.apps.googleusercontent.com', facebookAppId: '1234567890123456' }).success, true);
  assert.equal(integrationsBody.safeParse({ googleClientId: '', facebookAppId: '' }).success, true);
});

test('account video and free gift offers: defaults, and what the admin may save', () => {
  const s = Settings.hydrate({ _id: new Types.ObjectId(), key: 'global' }).toObject();
  assert.equal(s.profileVideo.enabled, false);
  assert.deepEqual(s.giftOffers, []);

  assert.equal(adminSettingsBody.safeParse({ profileVideo: { enabled: true, url: 'https://youtu.be/abcdefghijk', moreUrl: 'https://www.youtube.com/@bingoor' } }).success, true);
  assert.equal(adminSettingsBody.safeParse({ profileVideo: { moreUrl: 'youtube.com/@bingoor' } }).success, false);

  const photos = (n: number) => Array.from({ length: n }, (_, i) => `https://api.bingoor.com/uploads/p${i}.jpg`);
  assert.equal(adminSettingsBody.safeParse({ giftOffers: [{ text: 'Free bag above 999', images: photos(5) }, { text: 'Text only', images: [] }] }).success, true);
  assert.equal(adminSettingsBody.safeParse({ giftOffers: [{ text: '', images: photos(11) }] }).success, false);
});
