import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import app from '../src/app';
import { User } from '../src/models/User';
import { signAccessToken } from '../src/utils/jwt';

test('admin saves the account video and free gift offers; the website reads them', { timeout: 900000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.2.6' }, instance: { launchTimeout: 60000 } });
  await mongoose.connect(db.getUri());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  try {
    const admin = await User.create({ name: 'Admin', phone: '9000000002', password: 'test-password', role: 'admin' });
    const auth = { 'content-type': 'application/json', authorization: `Bearer ${signAccessToken(String(admin._id), 'admin')}` };
    const patch = (body: unknown) => fetch(`${base}/admin/settings`, { method: 'PATCH', headers: auth, body: JSON.stringify(body) });
    const pub = async () => ((await (await fetch(`${base}/settings/public`)).json()) as { data: any }).data;
    const gifts = async () => ((await (await fetch(`${base}/gift-offers`)).json()) as { data: any }).data;

    // Nothing set yet: no video, no offers.
    await fetch(`${base}/admin/settings`, { headers: auth });
    assert.equal((await pub()).profileVideo, null);
    assert.deepEqual(await gifts(), []);

    // Saved but switched off: still hidden.
    assert.equal((await patch({ profileVideo: { enabled: false, url: 'https://youtu.be/abcdefghijk', moreUrl: 'https://www.youtube.com/@bingoor' } })).status, 200);
    assert.equal((await pub()).profileVideo, null);

    // Switched on: the website gets the video and the channel link.
    assert.equal((await patch({ profileVideo: { enabled: true } })).status, 200);
    assert.deepEqual((await pub()).profileVideo, { url: 'https://youtu.be/abcdefghijk', moreUrl: 'https://www.youtube.com/@bingoor' });

    // Offers keep their order; text-only and photo-only boxes both show; empty boxes are dropped.
    const photos = Array.from({ length: 5 }, (_, i) => `https://api.bingoor.com/uploads/gift${i}.jpg`);
    const saved = await patch({
      giftOffers: [
        { text: 'Free bag on orders above 999\nThis week only', images: photos },
        { text: 'Text only offer', images: [] },
        { text: '   ', images: [] },
        { text: '', images: [photos[0]] },
      ],
    });
    assert.equal(saved.status, 200);
    const list = await gifts();
    assert.equal(list.length, 3);
    assert.equal(list[0].images.length, 5);
    assert.equal(list[0].text, 'Free bag on orders above 999\nThis week only');
    assert.equal(list[1].text, 'Text only offer');
    assert.deepEqual(list[2], { text: '', images: [photos[0]] });

    // More than 10 photos in one offer is refused.
    const tooMany = Array.from({ length: 11 }, (_, i) => `https://api.bingoor.com/uploads/x${i}.jpg`);
    assert.equal((await patch({ giftOffers: [{ text: 'x', images: tooMany }] })).status, 400);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
