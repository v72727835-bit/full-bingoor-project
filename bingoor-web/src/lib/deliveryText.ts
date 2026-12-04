import { Home } from './types';

/** The delivery promise to show next to products and in the header: "19 min", "2 hours", "Next day delivery". */
export function shortDelivery(home: Pick<Home, 'deliveryMins' | 'deliveryText'> | null | undefined): string {
  if (!home) return '';
  // The admin's words in full ("19 minute delivery", "2 hour delivery"), never shortened to "19 min".
  return home.deliveryText || `${home.deliveryMins} minute delivery`;
}

/** Words for a number of days when the server sent none (older responses). */
export function daysText(days: number): string {
  return days >= 2 ? `${days} days delivery` : days === 1 ? 'Next day delivery' : '19 minute delivery';
}

/** The delivery time for a cart quote: exactly what the admin typed for the customer's distance row. */
export function quoteDeliveryText(quote: { deliveryText?: string; days: number }): string {
  return quote.deliveryText?.trim() || daysText(quote.days);
}
