import { Home } from './types';

/** Delivery promise for products and header: "19 min", "2 hours", "Next day delivery". */
export function shortDelivery(home: Pick<Home, 'deliveryMins' | 'deliveryText'> | null | undefined): string {
  if (!home) return '';
  // full words ("19 minute delivery"), never "19 min"
  return home.deliveryText || `${home.deliveryMins} minute delivery`;
}

/** Words for a number of days when the server sent none (older responses). */
export function daysText(days: number): string {
  return days >= 2 ? `${days} days delivery` : days === 1 ? 'Next day delivery' : '19 minute delivery';
}

/** ETA for a cart quote, exactly as the admin typed it for that row. */
export function quoteDeliveryText(quote: { deliveryText?: string; days: number }): string {
  return quote.deliveryText?.trim() || daysText(quote.days);
}
