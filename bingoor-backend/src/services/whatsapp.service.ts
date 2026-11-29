import { getIntegrations } from './integrations.service';

/**
 * A WhatsApp message to the customer the moment an order is placed (from the app or the website), through the
 * Meta WhatsApp Cloud API. The admin saves the access token and phone number id in Login & Payments; until then
 * (or when switched off) this does nothing, so orders work exactly as before.
 *
 * Meta only lets a business start a conversation with an APPROVED TEMPLATE. When the admin enters a template name
 * it is sent with the customer's name, order number, item count, total and payment as {{1}}..{{5}}; without one a
 * plain text message is sent, which Meta delivers only inside the customer's 24-hour window.
 *
 * It never throws and never blocks checkout: a failed message is logged and swallowed.
 */

const GRAPH_VERSION = 'v21.0';

/** Meta needs E.164 digits with the country code and no "+". Defaults to India (91). */
export function toWhatsAppNumber(phone?: string): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 10) digits = '91' + digits;
  if (digits.length < 11 || digits.length > 15) return null;
  return digits;
}

export interface OrderAlert {
  phone?: string;
  name?: string;
  orderNumber?: string | number;
  total?: number;
  itemCount?: number;
  paymentMethod?: 'cod' | 'online';
}

/** The JSON body Meta expects, for a template or for plain text. Exported so it can be tested without the network. */
export function buildOrderMessage(order: OrderAlert, to: string, template?: { name: string; lang: string }) {
  const pay = order.paymentMethod === 'cod' ? 'Cash on delivery' : 'Paid online';
  if (template?.name) {
    const params = [order.name || 'there', String(order.orderNumber ?? ''), String(order.itemCount ?? 0), `₹${order.total ?? 0}`, pay];
    return {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: { name: template.name, language: { code: template.lang || 'en' }, components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] },
    };
  }
  const body =
    `Hi ${order.name || 'there'}, your Bingoor order #${order.orderNumber ?? ''} is confirmed.\n` +
    `${order.itemCount ?? 0} item(s) · Total ₹${order.total ?? 0} · ${pay}.\n` +
    `We will let you know as it is packed and on the way. Thank you for shopping with Bingoor!`;
  return { messaging_product: 'whatsapp', to, type: 'text', text: { body } };
}

export async function sendOrderWhatsApp(order: OrderAlert): Promise<void> {
  try {
    const { whatsapp } = await getIntegrations();
    if (!whatsapp.enabled || !whatsapp.token || !whatsapp.phoneNumberId) return;
    const to = toWhatsAppNumber(order.phone);
    if (!to) return;
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${whatsapp.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${whatsapp.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildOrderMessage(order, to, whatsapp.templateName ? { name: whatsapp.templateName, lang: whatsapp.templateLang } : undefined)),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.warn('[whatsapp] order alert failed', res.status, detail.slice(0, 300));
    }
  } catch (err) {
    console.warn('[whatsapp] order alert error', (err as Error).message);
  }
}
