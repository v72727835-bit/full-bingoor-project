import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildOrderMessage, toWhatsAppNumber } from '../src/services/whatsapp.service';

test('Indian numbers become E.164 digits; bad numbers are skipped', () => {
  assert.equal(toWhatsAppNumber('98765 43210'), '919876543210');
  assert.equal(toWhatsAppNumber('+91 98765-43210'), '919876543210');
  assert.equal(toWhatsAppNumber('123'), null);
  assert.equal(toWhatsAppNumber(undefined), null);
});

const order = { name: 'Priya', orderNumber: 'BG-1042', total: 601, itemCount: 3, paymentMethod: 'cod' as const };

test('with no template a plain text confirmation is sent', () => {
  const m = buildOrderMessage(order, '919876543210') as { type: string; text: { body: string } };
  assert.equal(m.type, 'text');
  assert.match(m.text.body, /Hi Priya, your Bingoor order #BG-1042 is confirmed/);
  assert.match(m.text.body, /3 item\(s\) · Total ₹601 · Cash on delivery/);
});

test('with an approved template its five body variables are filled in order', () => {
  const m = buildOrderMessage(order, '919876543210', { name: 'order_placed', lang: 'en' }) as any;
  assert.equal(m.type, 'template');
  assert.equal(m.template.name, 'order_placed');
  assert.equal(m.template.language.code, 'en');
  assert.deepEqual(m.template.components[0].parameters.map((p: { text: string }) => p.text), ['Priya', 'BG-1042', '3', '₹601', 'Cash on delivery']);
});
