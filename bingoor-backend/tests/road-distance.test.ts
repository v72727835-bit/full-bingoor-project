import './env';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { clearRoadCache, decodePolyline, ROAD_FACTOR, roadKm, roadLegs, roadLegsTo, roadRoute, testRoadDistance, waypointsAlong } from '../src/services/roadDistance.service';
import { haversineKm } from '../src/utils/helpers';

/* Distances are by the SHORTEST ROAD route from Google (project rule: Google exclusively), never a straight line. */
const A = { lat: 26.814162, lng: 75.773166 }; // warehouse
const B = { lat: 26.9, lng: 75.8 };
const C = { lat: 26.7, lng: 75.7 };

// A real Google encoded polyline: decodes to (38.5,-120.2) (40.7,-120.95) (43.252,-126.453).
const POLY = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
/** A Google Directions reply: one route per distance (metres), each with the sample polyline. */
const google = (...metres: number[]) => () =>
  new Response(JSON.stringify({ status: 'OK', routes: metres.map((value) => ({ legs: [{ distance: { value } }], overview_polyline: { points: POLY } })) }), { status: 200 });

let urls: string[] = [];
let reply: (url: string) => Response = () => new Response('{}', { status: 200 });
beforeEach(() => {
  process.env.ROAD_DISTANCE_MODE = 'road';
  process.env.GOOGLE_DIRECTIONS_API_KEY = 'server-key'; // Google is the only provider; a key must be present to reach it.
  clearRoadCache();
  urls = [];
  mock.method(globalThis, 'fetch', async (url: unknown) => { urls.push(String(url)); return reply(String(url)); });
});
afterEach(() => { mock.restoreAll(); process.env.ROAD_DISTANCE_MODE = 'straight'; delete process.env.GOOGLE_DIRECTIONS_API_KEY; });

test('the distance is the SHORTEST of Google\'s road routes, not the quickest', async () => {
  reply = google(20000, 17500, 21000); // the quickest road is 20 km; a shorter one is 17.5 km
  const legs = await roadLegs(A, [B]);
  assert.deepEqual(legs.map((l) => [l.km, l.road]), [[17.5, true]]);
  assert.match(urls[0], /^https:\/\/maps\.googleapis\.com\/maps\/api\/directions\/json\?/);
  assert.match(urls[0], /origin=26\.814162,75\.773166/);
  assert.match(urls[0], /destination=26\.9,75\.8/, 'customer end');
  assert.match(urls[0], /alternatives=true/, 'asks for the other roads too');
});

test('each place gets its own road; the answers are remembered', async () => {
  reply = (url) => google(url.includes('destination=26.9,75.8') ? 13256.6 : 17590)();
  const legs = await roadLegs(A, [B, C]);
  assert.deepEqual(legs.map((l) => l.km), [13.26, 17.59]);
  assert.equal(urls.length, 2);
  const first = await roadKm(A, B);
  const again = await roadKm({ lat: A.lat + 0.00001, lng: A.lng }, B); // ~1 m away: the same cache entry
  assert.equal(again, first);
  assert.equal(urls.length, 2, 'no new lookups');
  assert.ok(first > haversineKm(A.lat, A.lng, B.lat, B.lng), 'a road is longer than the straight line');
});

test('when Google is down the estimate is the straight line plus a road allowance, and it recovers', async () => {
  reply = () => { throw new Error('network down'); };
  const legs = await roadLegs(A, [B]);
  const straight = haversineKm(A.lat, A.lng, B.lat, B.lng);
  assert.equal(legs[0].road, false);
  assert.equal(legs[0].km, Math.round(straight * ROAD_FACTOR * 100) / 100);
  const before = urls.length;
  await roadLegs(A, [B]);
  assert.equal(urls.length, before, 'the estimate is held briefly, so no new request');
  clearRoadCache(); // the pause is over
  reply = google(13256.6);
  assert.equal((await roadLegs(A, [B]))[0].road, true);
});

test('an HTTP error or a place with no road falls back to an estimate for that place only', async () => {
  reply = () => new Response('slow down', { status: 429 });
  assert.equal((await roadLegs(A, [B]))[0].road, false);
  clearRoadCache();
  reply = (url) => (url.includes('destination=26.9,75.8') ? new Response(JSON.stringify({ status: 'ZERO_RESULTS', routes: [] }), { status: 200 }) : google(17590)());
  const legs = await roadLegs(A, [B, C]);
  assert.equal(legs[0].road, false, 'no road found to B');
  assert.deepEqual([legs[1].road, legs[1].km], [true, 17.59]);
});

test('roadRoute draws the SHORTEST road, as [lat, lng] points, and never a straight line', async () => {
  reply = google(20000, 17500);
  const r = await roadRoute(A, B);
  assert.equal(r.km, 17.5);
  assert.equal(r.points?.length, 3, 'the road is drawn from Google\'s polyline');
  assert.deepEqual(r.points?.[0], [38.5, -120.2]);
  clearRoadCache();
  reply = () => { throw new Error('down'); };
  const down = await roadRoute(A, B);
  assert.equal(down.road, false);
  assert.equal(down.points, null);
});

test('a refused Google key falls back to an estimate and is not asked again for a while', async () => {
  // The key is refused (e.g. restricted to websites): the straight-line estimate is used, and Google is not hammered.
  reply = () => new Response(JSON.stringify({ status: 'REQUEST_DENIED', error_message: 'referer restrictions' }), { status: 200 });
  assert.equal((await roadLegs(A, [B]))[0].road, false);
  const googleCalls = urls.filter((u) => u.startsWith('https://maps.googleapis.com')).length;
  assert.equal(googleCalls, 1);
  assert.equal((await roadLegs(A, [C]))[0].road, false);
  assert.equal(urls.filter((u) => u.startsWith('https://maps.googleapis.com')).length, 1, 'not asked again after a refusal');
});

test('waypointsAlong picks a few points along the road so a map app follows the same route', () => {
  const pts: [number, number][] = Array.from({ length: 11 }, (_, i) => [26 + i * 0.01, 75] as [number, number]);
  const w = waypointsAlong(pts, 3);
  assert.equal(w.length, 3);
  assert.deepEqual(w.map((p) => p.lat), [26.03, 26.05, 26.08], 'evenly spaced along the road');
  assert.deepEqual(waypointsAlong(pts.slice(0, 2), 3), [], 'a two-point road needs none');
  assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')[0], [38.5, -120.2]);
});

test('roadLegsTo measures from each warehouse TO the customer (the direction a rider drives)', async () => {
  reply = (url) => google(url.includes('origin=26.9,75.8') ? 9000 : 12000)();
  const legs = await roadLegsTo([B, C], A); // two warehouses -> the customer at A
  assert.deepEqual(legs.map((l) => l.km), [9, 12]);
  assert.ok(urls.every((u) => /destination=26\.814162,75\.773166/.test(u)), 'every trip ends at the customer');
});

test('the admin check says whether Google answered and what Google said', async () => {
  // A website-only key is refused: km fall back to an estimate and the admin is told why.
  reply = () => new Response(JSON.stringify({ status: 'REQUEST_DENIED', error_message: 'API keys with referer restrictions cannot be used with this API.' }), { status: 200 });
  const r = await testRoadDistance(A, B);
  assert.equal(r.provider, 'estimate');
  assert.equal(r.googleKey, true);
  assert.equal(r.google?.status, 'REQUEST_DENIED');
  assert.match(String(r.google?.message), /referer restrictions/);
  // A working server key: Google answers and that is what is used everywhere.
  reply = google(9100);
  const okr = await testRoadDistance(A, B);
  assert.equal(okr.provider, 'google');
  assert.equal(okr.km, 9.1);
});
