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

/** Seconds the customer has to pick a product after taking out the one added for them. */
export const PICK_SECONDS = 20;

/** The message (English and Hindi) shown with the timer after the added product was taken out. n = how many were added. */
export function autoRemovedMessage(n: number): { en: string; hi: string } {
  const k = Math.max(1, n);
  const many = k > 1;
  return {
    en: `${many ? `These ${k} products were` : 'This product was'} added to complete your order. If you remove ${many ? 'them' : 'it'}, your order cannot be placed. So either select any ${k} product${many ? 's' : ''} from the list below, otherwise within ${PICK_SECONDS} seconds we will add ${k} product${many ? 's' : ''} again to complete your purchase.`,
    hi: `${many ? `ये ${k} प्रोडक्ट` : 'यह प्रोडक्ट'} आपका ऑर्डर पूरा करने के लिए जोड़ा गया था। इसे हटाने पर आपका ऑर्डर नहीं हो पाएगा। इसलिए नीचे की लिस्ट से कोई भी ${k} प्रोडक्ट चुनें, नहीं तो ${PICK_SECONDS} सेकंड में हम आपकी खरीदारी पूरी करने के लिए ${k} प्रोडक्ट फिर से जोड़ देंगे।`,
  };
}
