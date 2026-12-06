import { DEFAULT_PAYMENT_OPTIONS, ISettings, PayOption, PaymentOptionSetting } from '../models/Settings';
import { round2 } from '../utils/helpers';

export type Slot = 'instant' | 'twoHour' | 'nextDay';

export interface Quote {
  distanceKm: number | null;
  /** Items minus nothing: the amount the free-delivery and minimum rules look at. */
  subtotal: number;
  minOrder: number;
  meetsMinOrder: boolean;
  /** Kept for older app builds: always false now (the minimum is required in every row). */
  belowMinPaysFee: boolean;
  handlingFee: number;
  /** The charge for the slot or distance, before any waiver. */
  baseDeliveryFee: number;
  /** What is actually charged: 0 once the free-delivery amount is reached. */
  deliveryFee: number;
  freeAbove: number;
  /** "Add Rs X more for free delivery" - 0 when already free. */
  addForFree: number;
  twoHourFee: number;
  /** Delivery days (0 = same day). */
  days: number;
  /** The delivery time customers see, exactly as the admin typed it for this distance row. */
  deliveryText: string;
  redOrder: boolean;
  /** Beyond the last band: routed to the special long-distance rider. */
  longDistance: boolean;
  codAllowed: boolean;
  codMessage?: string;
  total: number;
}

type Pricing = ISettings['pricing'];
type Band = Pricing['bands'][number];
type QuoteSettings = Pick<ISettings, 'pricing' | 'twoHourCharge'> & Partial<Pick<ISettings, 'deliverySlots'>>;

const DEFAULTS: Pricing = {
  handlingFee: 2,
  bands: [
    { upToKm: 9, minOrder: 199, freeAbove: 199, fee: 39, nextDay: false, redOrder: false, points: 0, deliveryText: '19 minute delivery', days: 0 },
    { upToKm: 15, minOrder: 299, freeAbove: 999, fee: 70, nextDay: false, redOrder: true, points: 70, deliveryText: '19 minute delivery', days: 0 },
    { upToKm: 25, minOrder: 599, freeAbove: 699, fee: 100, nextDay: true, redOrder: false, points: 150, deliveryText: 'Next day delivery', days: 1 },
    { upToKm: 30, minOrder: 699, freeAbove: 1199, fee: 150, nextDay: true, redOrder: false, points: 180, deliveryText: 'Next day delivery', days: 1 },
  ],
  beyondDays: 3,
  beyondMinOrder: 199,
  beyondCodDisabled: true,
  beyondCodMessage: 'For long distance "COD" option is not available',
};

/** Rows saved before per-row times existed: up to 15 km same day, then next day. */
function legacyDays(b: Band): number {
  return b.upToKm <= 15 ? 0 : 1;
}

/** How many days a row promises (0 = same day). */
export function bandDays(b: Band): number {
  return typeof b.days === 'number' && b.days >= 0 ? Math.round(b.days) : legacyDays(b);
}

/** Default text for N days: 0 = the admin's first delivery time ("19 minutes"), 1 = "Next day delivery", N = "N days delivery". */
export function deliveryTextFor(settings: Partial<Pick<ISettings, 'deliverySlots'>> | null, days: number): string {
  if (days >= 2) return `${days} days delivery`;
  if (days === 1) return 'Next day delivery';
  return fullDeliveryText(settings?.deliverySlots?.find((x) => x.enabled && x.label?.trim())?.label) || '19 minute delivery';
}

/**
 * Always full words: "19 min" / "19 minutes" / "2 hr" -> "19 minute delivery" / "2 hour delivery".
 * Anything else stays as typed.
 */
export function fullDeliveryText(text: string | null | undefined): string {
  const t = (text ?? '').trim();
  const m = /^(\d+)\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\.?$/i.exec(t);
  if (!m) return t;
  return `${m[1]} ${/^m/i.test(m[2]) ? 'minute' : 'hour'} delivery`;
}

/** The rows, nearest first. */
export function sortedBands(settings: Pick<ISettings, 'pricing'> | null): Band[] {
  const pricing = settings?.pricing?.bands?.length ? settings.pricing : DEFAULTS;
  return [...pricing.bands].sort((a, b) => a.upToKm - b.upToKm);
}

/**
 * Price one delivery from the admin's distance rows. Road km from the warehouse
 * picks the row (previous row's km up to this one); the row sets min order, free
 * delivery, fee, red order, points and the ETA text. Past the last row the
 * long-distance rules apply. Handling fee always added.
 *
 * Min order must be reached in every row; delivery fee is charged below the free-delivery amount.
 */
export function quoteDelivery(
  settings: QuoteSettings | null,
  input: { subtotal: number; distanceKm: number | null; slot: Slot; fallbackFee?: number; farCharge?: number },
): Quote {
  const pricing = settings?.pricing?.bands?.length ? settings.pricing : DEFAULTS;
  const handlingFee = pricing.handlingFee ?? DEFAULTS.handlingFee;
  const bands = sortedBands(settings);
  const { subtotal, distanceKm, slot } = input;

  // unknown distance: nearest row, so nobody is blocked before picking a place
  let band: Band | undefined = distanceKm === null ? bands[0] : bands.find((b) => distanceKm <= b.upToKm);
  const longDistance = !band;
  let minOrder: number;
  let freeAbove: number;
  let fee: number;
  let days: number;
  let deliveryText: string;
  let redOrder = false;
  if (band) {
    minOrder = band.minOrder;
    freeAbove = band.freeAbove;
    fee = band.fee;
    redOrder = !!band.redOrder;
    days = bandDays(band);
    // same-day rows use the admin's first delivery time text everywhere;
    // next-day and longer use their own row text
    deliveryText = days === 0 ? deliveryTextFor(settings, 0) : fullDeliveryText(band.deliveryText) || deliveryTextFor(settings, days);
  } else {
    band = bands[bands.length - 1];
    minOrder = pricing.beyondMinOrder ?? band.minOrder;
    freeAbove = band.freeAbove;
    fee = pricing.beyondFee ?? band.fee;
    days = pricing.beyondDays ?? 3;
    deliveryText = fullDeliveryText(pricing.beyondDeliveryText) || deliveryTextFor(settings, days);
  }
  // Past the last row (30 km+): sum of per-product delivery charges, always charged.
  // Only if no product has one does the old long-distance / last row fee apply.
  const productCharge = longDistance && (input.farCharge ?? 0) > 0 ? round2(input.farCharge!) : 0;
  if (productCharge) {
    fee = productCharge;
    freeAbove = Number.POSITIVE_INFINITY;
  }
  // A stale "next day" slot only matters while the distance is unknown.
  if (distanceKm === null && slot === 'nextDay' && days < 1) {
    days = 1;
    deliveryText = deliveryTextFor(settings, 1);
  }

  // min order applies in every row incl. the nearest; fee charged until free-delivery amount
  const belowMinPaysFee = false;
  const meetsMinOrder = subtotal >= minOrder;

  const twoHourFee = slot === 'twoHour' && settings?.twoHourCharge?.enabled ? settings.twoHourCharge.amount : 0;
  const deliveryFee = subtotal < freeAbove ? fee : 0;
  const addForFree = Number.isFinite(freeAbove) ? Math.max(0, round2(freeAbove - subtotal)) : 0;
  if (!Number.isFinite(freeAbove)) freeAbove = 0;

  return {
    distanceKm: distanceKm === null ? null : round2(distanceKm),
    subtotal,
    minOrder,
    meetsMinOrder,
    belowMinPaysFee,
    handlingFee,
    baseDeliveryFee: fee,
    deliveryFee,
    freeAbove,
    addForFree,
    twoHourFee,
    days,
    deliveryText,
    redOrder,
    longDistance,
    // no COD past the last band (too far to send a rider with cash).
    // Per-product payment rules are applied on top in the controllers.
    codAllowed: !(longDistance && (pricing.beyondCodDisabled ?? true)),
    total: round2(subtotal + deliveryFee + handlingFee + twoHourFee),
  };
}

/** Payment options with the admin's charges; unsaved ones use defaults. */
export function paymentOptions(settings: Pick<ISettings, 'paymentOptions'> | null): PaymentOptionSetting[] {
  const saved = settings?.paymentOptions ?? [];
  return DEFAULT_PAYMENT_OPTIONS.map((d) => ({ ...d, ...(saved.find((s) => s.key === d.key) ?? {}) }));
}

/** The percent charged for this option on a bill of `amount`. */
export function paymentFeePct(option: PaymentOptionSetting | undefined, amount: number): number {
  if (!option) return 0;
  return option.highPct !== undefined && option.highPct !== null && option.highFrom && amount >= option.highFrom ? option.highPct : option.pct;
}

/** What paying with `key` adds to a bill of `amount` (rupees, 2 decimals). */
export function paymentFee(settings: Pick<ISettings, 'paymentOptions'> | null, key: PayOption | undefined, amount: number): number {
  if (!key) return 0;
  const option = paymentOptions(settings).find((o) => o.key === key);
  return round2((amount * paymentFeePct(option, amount)) / 100);
}

/** Daily COD cut-off (default 7 PM, set in admin). Returns whether COD is blocked now and the message. IST. */
export function codTimeBlocked(
  settings: Pick<ISettings, 'cod'> | null,
  now: Date = new Date(),
): { enabled: boolean; time: string; blocked: boolean; message: string } {
  const cod = settings?.cod;
  const time = cod?.cutoffTime || '19:00';
  const message = cod?.cutoffMessage || 'After 7 PM COD option is not available';
  if (!cod?.cutoffEnabled) return { enabled: false, time, blocked: false, message };
  const [h, m] = time.split(':').map((n) => Number(n));
  const cutoffMin = (Number.isFinite(h) ? h : 19) * 60 + (Number.isFinite(m) ? m : 0);
  const IST = 330 * 60_000;
  const local = new Date(now.getTime() + IST);
  const nowMin = local.getUTCHours() * 60 + local.getUTCMinutes();
  return { enabled: true, time, blocked: nowMin >= cutoffMin, message };
}

/** Delivery days for an order. 6-day aisles only count if every item is from one; otherwise `quoteDays`. */
export function orderDeliveryDays(quoteDays: number, lineDays: number[]): number {
  return lineDays.length > 0 && lineDays.every((d) => d > 0) ? Math.max(quoteDays, ...lineDays) : quoteDays;
}

/**
 * One quote for the whole basket however many warehouses fill it. Min order,
 * free delivery and fees go by the cart total (Rs 199 overall, not per
 * warehouse). Band is picked by the farthest warehouse so the promise is never
 * better than the slowest leg. Fees charged once.
 */
export function quoteCart(
  settings: QuoteSettings | null,
  input: { groups: { subtotal: number; distanceKm: number | null; farCharge?: number }[]; slot: Slot },
): Quote {
  const subtotal = round2(input.groups.reduce((s, g) => s + g.subtotal, 0));
  const farCharge = round2(input.groups.reduce((s, g) => s + (g.farCharge ?? 0), 0));
  const known = input.groups.map((g) => g.distanceKm).filter((d): d is number => d !== null);
  const distanceKm = known.length ? Math.max(...known) : null;
  return quoteDelivery(settings, { subtotal, distanceKm, slot: input.slot, farCharge });
}

/**
 * Cart points needed before checkout, by distance. E.g. up to 9 km none,
 * 9-15 km 70, 15-25 km 150, 25-30 km 180. Bands without a number use the global
 * target; past the last band the "beyond" number (else the last band's).
 */
export function pointsTarget(
  settings: Pick<ISettings, 'pricing' | 'cartPoints'> | null,
  distanceKm: number | null,
): number {
  const rule = settings?.cartPoints;
  if (!rule?.enabled) return 0;
  const global = rule.target ?? 0;
  const bands = [...(settings?.pricing?.bands ?? [])].sort((a, b) => a.upToKm - b.upToKm);
  // no distance -> no band -> nothing required (falling back to the global target
  // made the site add 50-point products near the warehouse)
  if (distanceKm === null) return 0;
  if (!bands.length) return global;
  const own = (n: number | null | undefined) => (typeof n === 'number' && n >= 0 ? n : undefined);
  const band = bands.find((b) => distanceKm <= b.upToKm);
  // The first (nearest) row never needs points (client: "0-9 km: point ki jarurat nahi hai").
  if (band === bands[0]) return 0;
  if (band) return own(band.points) ?? global;
  // past the last row only "Long distance: points needed" applies; blank = none
  return own(settings?.pricing?.beyondPoints) ?? 0;
}
