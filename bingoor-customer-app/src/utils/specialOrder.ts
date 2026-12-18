/** Links for the admin's special-order numbers. */

const digitsOf = (n?: string | null) => (n ?? '').replace(/[^0-9]/g, '');

/** `tel:` link; keeps a leading + for international numbers. */
export function telLink(n?: string | null): string | null {
  const d = digitsOf(n);
  if (!d) return null;
  return `tel:${(n ?? '').trim().startsWith('+') ? '+' : ''}${d}`;
}

/** wa.me link. A plain 10-digit Indian number gets 91 in front, as WhatsApp needs it. */
export function whatsappLink(n?: string | null, text = 'Hi Bingoor, I want to place a special order.'): string | null {
  let d = digitsOf(n);
  if (!d) return null;
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
