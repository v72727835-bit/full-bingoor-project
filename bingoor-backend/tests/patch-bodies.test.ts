import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as schemas from '../src/validators/schemas';

/*
 * A PATCH body must only carry what was sent. zod 4 fills in `.default()` values inside
 * `.partial()`, so a price-only product edit used to wipe images, tags and stock.
 */
test('update bodies never fill in defaults for fields that were not sent', () => {
  const bodies = Object.entries(schemas).filter(([name]) => /UpdateBody$/.test(name)) as [string, { safeParse(v: unknown): { success: boolean; data?: unknown } }][];
  assert.ok(bodies.length >= 8);
  for (const [name, body] of bodies) {
    const parsed = body.safeParse({});
    if (parsed.success) assert.deepEqual(parsed.data, {}, name);
  }
  assert.deepEqual(schemas.adminProductUpdateBody.parse({ price: 10 }), { price: 10 });
  assert.deepEqual(schemas.adminProductGroupBody.shape.patch.parse({ isActive: false }), { isActive: false });
  assert.deepEqual(schemas.adminShopUpdateBody.parse({ isOpen: false }), { isOpen: false });
  assert.deepEqual(schemas.blogPostUpdateBody.parse({ title: 'Hello there' }), { title: 'Hello there' });
  assert.deepEqual(schemas.addressUpdateBody.parse({ city: 'Jaipur' }), { city: 'Jaipur' });
});
