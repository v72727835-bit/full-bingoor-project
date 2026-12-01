/** The delivery promise to show on cards and headers: "19 min", "2 hours", "Next day delivery". */
export function shortDelivery(home: { deliveryMins?: number; deliveryText?: string } | null | undefined): string {
  if (!home) return '19 min';
  const text = home.deliveryText || `${home.deliveryMins ?? 19} minutes`;
  return text.replace(/\bminutes?\b/i, 'min');
}

/** Words for a number of days when the server sent none (older responses). */
export function daysText(days: number): string {
  return days >= 2 ? `${days} days delivery` : days === 1 ? 'Next day delivery' : '19 minutes';
}

/** The delivery time for a cart quote: exactly what the admin typed for the customer's distance row. */
export function quoteDeliveryText(q: { deliveryText?: string; days?: number }): string {
  return q.deliveryText?.trim() || daysText(q.days ?? 0);
}
