/**
 * The points product that was added for the customer when they went to checkout (kept for this browser tab),
 * so the cart can warn them before they take it out again.
 */
const KEY = 'bingoor_points_auto';

export function rememberAutoAdded(productId: string): void {
  try {
    sessionStorage.setItem(KEY, productId);
  } catch {
    /* private mode: the warning just will not show */
  }
}

export function autoAddedId(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function forgetAutoAdded(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to do */
  }
}

/** What the customer is told when they try to take the added product out. */
export const AUTO_REMOVE_MESSAGE =
  'This product was added to complete your order. If you remove it, your order cannot be placed - when you press Proceed to checkout, it (or a similar product) will be added again automatically.';
