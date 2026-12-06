/** Delivery promise for cards and headers: "19 min", "2 hours", "Next day delivery". */
export function shortDelivery(home: { deliveryMins?: number; deliveryText?: string } | null | undefined): string {
  // full words ("19 minute delivery"), never "19 min"
  if (!home) return '19 minute delivery';
  return home.deliveryText || `${home.deliveryMins ?? 19} minute delivery`;
}

/** Words for a number of days when the server sent none (older responses). */
export function daysText(days: number): string {
  return days >= 2 ? `${days} days delivery` : days === 1 ? 'Next day delivery' : '19 minute delivery';
}

/** ETA for a cart quote, exactly as the admin typed it for that row. */
export function quoteDeliveryText(q: { deliveryText?: string; days?: number }): string {
  return q.deliveryText?.trim() || daysText(q.days ?? 0);
}
