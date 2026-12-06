import { Types } from 'mongoose';
import { Cart, MAX_QTY_PER_ITEM } from '../models/Cart';
import { Product } from '../models/Product';
import { Shop } from '../models/Shop';
import { User } from '../models/User';
import { farChargeOf, getCartView, guestCartView, lineIssue, resolveCart, ResolvedGroup } from '../services/cart.service';
import { deliveryTextFor, orderDeliveryDays, paymentFee, paymentOptions, quoteCart, Slot } from '../services/pricing.service';
import { codMessage, loadSettings, longDistanceCodMessage, productRules } from '../services/settings.service';
import { round2 } from '../utils/helpers';
import { roadKm } from '../services/roadDistance.service';
import { ApiError } from '../utils/ApiError';
import { keepCartOnServingWarehouse } from './catalog.controller';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';

/** Active pin from ?lat=&lng=, so the cart is priced for where the customer is now. */
function pinOf(query: Record<string, unknown>): { lat: number; lng: number } | null {
  const lat = Number(query.lat);
  const lng = Number(query.lng);
  return query.lat !== undefined && query.lng !== undefined && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

export const getCart = asyncHandler(async (req, res) => {
  // cart follows the shown warehouse: active pin, else default address
  let point: { lat?: number; lng?: number } | null | undefined = pinOf(req.query);
  if (!point) {
    const user = await User.findById(req.user!.id).select('addresses').lean();
    point = (user?.addresses?.find((a) => a.isDefault) ?? user?.addresses?.[0])?.location ?? null;
  }
  await keepCartOnServingWarehouse(req.user!.id, point);
  ok(res, await getCartView(req.user!.id, point));
});

export const addItem = asyncHandler(async (req, res) => {
  const { productId, quantity } = req.body as { productId: string; quantity: number };
  const userId = req.user!.id;

  const product = await Product.findOne({ _id: productId, isActive: true }).select('stock shop').lean();
  if (!product) throw new ApiError(404, 'Product not found');
  if (!(await Shop.exists({ _id: product.shop, isActive: true }))) throw new ApiError(404, 'This warehouse is not available');
  if (product.stock <= 0) throw new ApiError(409, 'This product is out of stock');

  const limit = Math.min(MAX_QTY_PER_ITEM, product.stock);

  // Atomic add so two quick taps don't clobber each other. The pipeline bumps
  // an existing line (clamped to `limit`) or appends one. `new: false` gives the
  // old doc so we can tell when the qty got clamped to stock.
  const before = await Cart.findOneAndUpdate(
    { user: userId },
    [
      {
        $set: {
          items: {
            $let: {
              vars: { items: { $ifNull: ['$items', []] } },
              in: {
                $cond: [
                  { $in: [product._id, { $map: { input: '$$items', in: '$$this.product' } }] },
                  {
                    $map: {
                      input: '$$items',
                      in: {
                        $cond: [
                          { $eq: ['$$this.product', product._id] },
                          { product: '$$this.product', quantity: { $min: [{ $add: ['$$this.quantity', quantity] }, limit] } },
                          '$$this',
                        ],
                      },
                    },
                  },
                  { $concatArrays: ['$$items', [{ product: product._id, quantity: { $min: [quantity, limit] } }]] },
                ],
              },
            },
          },
        },
      },
    ],
    { upsert: true, new: false },
  );

  const prevQty = before?.items.find((i) => String(i.product) === productId)?.quantity ?? 0;
  const wanted = prevQty + quantity;
  const finalQty = Math.min(wanted, limit);

  const view = await getCartView(userId, pinOf(req.query));
  ok(res, { ...view, ...(finalQty < wanted ? { notice: `Only ${finalQty} available - quantity adjusted` } : {}) });
});

export const updateItem = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  const { quantity } = req.body as { quantity: number };
  const userId = req.user!.id;

  if (quantity === 0) {
    const r = await Cart.updateOne({ user: userId }, { $pull: { items: { product: productId } } });
    if (!r.modifiedCount) throw new ApiError(404, 'Item is not in your cart');
  } else {
    const product = await Product.findOne({ _id: productId, isActive: true }).select('stock').lean();
    if (!product || product.stock <= 0) throw new ApiError(409, 'This product is no longer available');
    const qty = Math.min(quantity, MAX_QTY_PER_ITEM, product.stock);
    // Atomic positional set so a concurrent add/update can't clobber the line.
    const r = await Cart.updateOne(
      { user: userId, 'items.product': productId },
      { $set: { 'items.$[el].quantity': qty } },
      { arrayFilters: [{ 'el.product': new Types.ObjectId(productId) }] },
    );
    if (!r.matchedCount) throw new ApiError(404, 'Item is not in your cart');
  }
  ok(res, await getCartView(userId, pinOf(req.query)));
});

export const removeItem = asyncHandler(async (req, res) => {
  await Cart.updateOne({ user: req.user!.id }, { $pull: { items: { product: req.params.productId } } });
  ok(res, await getCartView(req.user!.id, pinOf(req.query)));
});

export const clearCart = asyncHandler(async (req, res) => {
  await Cart.updateOne({ user: req.user!.id }, { $set: { items: [] } });
  ok(res, await getCartView(req.user!.id, pinOf(req.query)));
});

/** Delivery cost for this basket and address: handling, delivery (free above the band amount), 2h charge, COD availability. */
export const quote = asyncHandler(async (req, res) => {
  const { addressId, lat, lng, slot } = req.query as unknown as { addressId?: string; lat?: number; lng?: number; slot: Slot };

  // active pin wins over the saved address pin
  let point: { lat: number; lng: number } | undefined;
  if (lat !== undefined && lng !== undefined) point = { lat, lng };
  if (!point && addressId) {
    const user = await User.findById(req.user!.id).select('addresses').lean();
    const a = user?.addresses?.find((x) => String(x._id) === addressId);
    if (a?.location?.lat && a.location.lng) point = { lat: a.location.lat, lng: a.location.lng };
  }
  // move the basket to the shown warehouse so price, order and rider all match
  await keepCartOnServingWarehouse(req.user!.id, point);
  const groups = await resolveCart(req.user!.id);
  ok(res, await quoteFor(groups, point, slot));
});

async function quoteFor(groups: ResolvedGroup[], point: { lat: number; lng: number } | undefined, slot: Slot) {
  const { settings } = await loadSettings();

  // Min order, free delivery and fees are judged on the whole cart, not per
  // warehouse. Checkout (runPlaceOrder) uses the same quoteCart.
  const legs = await Promise.all(groups.map(async (g) => {
    const subtotal = g.lines.reduce((s, l) => (lineIssue(g, l) ? s : s + l.product.price * l.quantity), 0);
    const c = g.shop.location?.coordinates;
    // Road km, as a rider drives it.
    const km = point && c ? await roadKm({ lat: c[1], lng: c[0] }, point) : null;
    return { subtotal, distanceKm: km, farCharge: farChargeOf(g) };
  }));
  const q = quoteCart(settings, { groups: legs, slot });
  const { subtotal, handlingFee, deliveryFee, twoHourFee, total, distanceKm, redOrder, longDistance, addForFree, freeAbove, minOrder, meetsMinOrder, belowMinPaysFee, baseDeliveryFee } = q;
  // Same 6-day rule as the placed order: only slows things down if every item
  // is from a 6-day aisle, otherwise distance decides.
  const days = groups.reduce((d, g) => {
    const lineDays = g.lines.map((l) => productRules(l.product.category).deliveryDays ?? 0);
    return Math.max(d, orderDeliveryDays(q.days, lineDays));
  }, 0);

  // COD can be off because of the basket or because of distance. Report distance
  // first since editing the cart won't fix it.
  const distanceCodAllowed = q.codAllowed;
  const productsAllowCod = groups.every((g) =>
    g.lines.every((l) => productRules(l.product.category, l.product.paymentMode).codAvailable),
  );
  const codAllowed = distanceCodAllowed && productsAllowCod;
  const message = !distanceCodAllowed ? longDistanceCodMessage() : productsAllowCod ? undefined : codMessage();
  // extra cost per payment method, shown next to each option at checkout
  const paymentFees = Object.fromEntries(paymentOptions(settings).map((o) => [o.key, paymentFee(settings, o.key, total)]));
  return {
    distanceKm,
    subtotal,
    minOrder,
    meetsMinOrder,
    /** Nearest row only: under the minimum, ordering anyway with the delivery fee. */
    belowMinPaysFee,
    handlingFee,
    baseDeliveryFee,
    deliveryFee,
    freeAbove,
    addForFree,
    twoHourFee,
    days,
    /** The admin's delivery time for this distance (a slower 6-day aisle shows its own days). */
    deliveryText: days === q.days ? q.deliveryText : deliveryTextFor(settings, days),
    redOrder,
    longDistance,
    codAllowed,
    total,
    paymentFees,
    ...(message ? { codMessage: message } : {}),
  };
}

/** Guest basket: items come from the browser/phone, priced like a saved cart. Nothing is stored. */
export const guestCart = asyncHandler(async (req, res) => {
  const { items, lat, lng, slot } = req.body as { items: { productId: string; quantity: number }[]; lat?: number; lng?: number; slot: Slot };
  // The same product twice adds up, and each line is capped like a real cart.
  const merged = new Map<string, number>();
  for (const i of items) merged.set(i.productId, Math.min(MAX_QTY_PER_ITEM, (merged.get(i.productId) ?? 0) + i.quantity));
  const point = lat !== undefined && lng !== undefined ? { lat, lng } : undefined;
  const { groups, view } = await guestCartView([...merged].map(([product, quantity]) => ({ product, quantity })), point);
  ok(res, { ...view, quote: await quoteFor(groups, point, slot) });
});

