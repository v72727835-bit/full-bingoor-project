import { roadRoute, waypointsAlong } from '../services/roadDistance.service';
import { FilterQuery, Types } from 'mongoose';
import { Order, IOrder } from '../models/Order';
import { riderWarehouseIds, User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { ok, pageMeta } from '../utils/response';
import { RequestHandler } from 'express';
import { autoPauseIfOverLimit, codSummary } from '../services/rider.service';
import { creditDeliveryEarning } from '../services/riderPay.service';
import { awardOrderCoins } from '../services/coins.service';
import { creditSellerEarnings } from '../services/sellerPay.service';
import { loadSettings } from '../services/settings.service';
import { haversineKm } from '../utils/helpers';

/** Every rider request marks them online (green dot in the admin panel). */
export const touchRider: RequestHandler = (req, _res, next) => {
  if (req.user?.role === 'rider') {
    User.updateOne({ _id: req.user.id }, { $set: { lastSeenAt: new Date() } }).catch(() => undefined);
  }
  next();
};

export const getProfile = asyncHandler(async (req, res) => {
  const rider = await User.findById(req.user!.id)
    .select('name phone email role warehouse warehouses isActive lastLoginAt createdAt riderPaused riderPausedAt riderCancelCount')
    .populate('warehouse', 'name')
    .populate('warehouses', 'name')
    .lean();
  if (!rider) throw new ApiError(404, 'Rider not found');

  const { settings } = await loadSettings();
  const limit = settings.riderCodLimit ?? 2000;
  const cod = (await codSummary([rider._id])).get(String(rider._id));
  const pending = cod?.pending ?? 0;

  // The two bell messages: hand in the cash, and (once paused) service stopped.
  const notices: string[] = [];
  if (limit && pending >= limit) notices.push('Submit order total payment to Cash department');
  if (rider.riderPaused) notices.push('Your delivery service has been stopped for a short time, so submit orders payment to Cash department');

  ok(res, {
    ...rider,
    codPending: pending,
    codCollected: cod?.total ?? 0,
    codToday: cod?.today ?? 0,
    codTodayDeliveries: cod?.todayDeliveries ?? 0,
    codLimit: limit,
    deliveredCount: cod?.deliveries ?? 0,
    cancelledCount: rider.riderCancelCount ?? 0,
    paused: !!rider.riderPaused,
    directDeliveryAllowed: settings.riderDirectDelivery ?? true,
    notices,
  });
});

/** Most open orders (pickups + the rider's own deliveries) one app screen ever holds. */
const OPEN_CAP = 100;
/** Orders the warehouse has accepted are shown to riders straight away; they can take one once it is ready. */
const UPCOMING = ['accepted', 'preparing', 'ready_for_pickup'];

/**
 * Orders of these warehouses for a rider: by the customer's nearest warehouse (`pickupShop`), which is the one the
 * customer was shown; an older order without it goes by its own warehouse.
 */
const ofWarehouses = (shops: Types.ObjectId[]): FilterQuery<IOrder> => ({
  $or: [{ pickupShop: { $in: shops } }, { pickupShop: { $exists: false }, shop: { $in: shops } }],
});

const SHOP_FIELDS = 'name address phone location';
type Populated = { shop?: unknown; pickupShop?: unknown };
/** The rider is shown - and navigated to - the customer's nearest warehouse, never another one. */
function asRiderOrder<T extends Populated>(order: T): T {
  if (order.pickupShop && typeof order.pickupShop === 'object') return { ...order, shop: order.pickupShop };
  return order;
}

const findRiderOrders = async (filter: FilterQuery<IOrder>, sort: 1 | -1, skip: number, limit: number) =>
  (await Order.find(filter).sort({ createdAt: sort }).skip(skip).limit(limit)
    .select('-statusHistory -deliveryOtp').populate('shop', SHOP_FIELDS).populate('pickupShop', SHOP_FIELDS).populate('user', 'name phone').lean())
    .map(asRiderOrder);

export const listOrders = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.query as unknown as { page: number; limit: number; status?: string };
  const rider = await User.findById(req.user!.id).select('warehouse warehouses riderPaused riderLongDistance').lean();
  const shops = rider ? riderWarehouseIds(rider) : [];
  if (!rider || !shops.length) throw new ApiError(400, 'No warehouse is assigned to this rider');
  // Long-distance orders go only to the special rider; everyone else never sees them.
  const base: FilterQuery<IOrder> = { ...(rider.riderLongDistance ? { longDistance: true } : { longDistance: { $ne: true } }), $and: [ofWarehouses(shops)] };
  const pickups: FilterQuery<IOrder> = { ...base, status: 'ready_for_pickup' };
  const active: FilterQuery<IOrder> = { ...base, rider: req.user!.id, status: 'out_for_delivery' };
  const delivered: FilterQuery<IOrder> = { ...base, rider: req.user!.id, status: 'delivered' };

  if (!status) {
    // The app's main list. Open work comes first and in full; delivered history is only the latest page.
    // (One list sorted oldest-first used to fill up with old deliveries, so new pickups never showed.)
    // A paused rider sees only their own orders - no new pickups until resumed.
    const open: FilterQuery<IOrder> = rider.riderPaused ? active : { ...base, $or: [{ status: { $in: UPCOMING }, rider: { $exists: false } }, { rider: req.user!.id, status: 'out_for_delivery' }] };
    const [openOrders, doneOrders, doneTotal] = await Promise.all([
      page === 1 ? findRiderOrders(open, 1, 0, OPEN_CAP) : Promise.resolve([]),
      findRiderOrders(delivered, -1, (page - 1) * limit, limit),
      Order.countDocuments(delivered),
    ]);
    return ok(res, [...openOrders, ...doneOrders], { ...pageMeta(page, limit, doneTotal), open: openOrders.length });
  }

  if (status === 'ready_for_pickup' && rider.riderPaused) return ok(res, [], pageMeta(page, limit, 0));
  const filter = status === 'ready_for_pickup' ? pickups : status === 'out_for_delivery' ? active : delivered;
  // Pickups oldest first (first come, first served); history newest first.
  const sort = status === 'delivered' ? -1 : 1;
  const [orders, total] = await Promise.all([
    findRiderOrders(filter, sort, (page - 1) * limit, limit),
    Order.countDocuments(filter),
  ]);
  ok(res, orders, pageMeta(page, limit, total));
});

/** A rider can take an order as soon as the warehouse accepts it (as the admin can assign one), not only once it is packed. */
export const acceptOrder = asyncHandler(async (req, res) => {
  const rider = await User.findById(req.user!.id).select('warehouse warehouses riderPaused riderLongDistance').lean();
  const shops = rider ? riderWarehouseIds(rider) : [];
  if (!rider || !shops.length) throw new ApiError(400, 'No warehouse is assigned to this rider');
  if (rider.riderPaused) {
    throw new ApiError(403, 'Your delivery service has been stopped for a short time. Submit your COD payment to the cash department.');
  }
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, ...ofWarehouses(shops), status: { $in: UPCOMING }, rider: { $exists: false }, ...(rider.riderLongDistance ? { longDistance: true } : { longDistance: { $ne: true } }) },
    { $set: { rider: req.user!.id, status: 'out_for_delivery' }, $push: { statusHistory: { status: 'out_for_delivery', at: new Date(), note: 'Accepted by rider' } } },
    { new: true },
  ).select('-statusHistory -deliveryOtp').populate('shop', SHOP_FIELDS).populate('pickupShop', SHOP_FIELDS).populate('user', 'name phone').lean();
  if (!order) throw new ApiError(409, 'This order is no longer available for pickup');
  ok(res, asRiderOrder(order));
});

export const deliverOrder = asyncHandler(async (req, res) => {
  const body = req.body as { otp?: string; direct?: boolean; lat?: number; lng?: number };
  const order = await Order.findOne({ _id: req.params.id, rider: req.user!.id, status: 'out_for_delivery' }).select('orderNumber deliveryOtp paymentMethod').lean();
  if (!order) throw new ApiError(404, 'Active delivery not found');
  const { settings } = await loadSettings();
  const directAllowed = settings.riderDirectDelivery ?? true;
  const otpOk = !!order.deliveryOtp && String(order.deliveryOtp).trim() === String(body.otp ?? '').trim();
  const direct = !!body.direct && !otpOk;
  if (direct && !directAllowed) {
    throw new ApiError(403, `Order ${order.orderNumber} needs the customer's 4-digit delivery OTP. Ask the customer to open this order and share it.`);
  }
  if (!direct && !otpOk) {
    throw new ApiError(400, `Incorrect delivery OTP for order ${order.orderNumber}. Ask the customer to open this order and share its 4-digit delivery OTP${directAllowed ? ', or mark it delivered directly' : ''}.`);
  }
  const now = new Date();
  const hasLoc = typeof body.lat === 'number' && typeof body.lng === 'number';
  // One atomic step: two taps (or a retried request) can't both deliver, so the
  // earnings below are credited exactly once.
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, rider: req.user!.id, status: 'out_for_delivery' },
    {
      $set: {
        status: 'delivered',
        deliveredAt: now,
        deliveredWithoutOtp: direct,
        ...(direct && hasLoc ? { deliveredAtLocation: { lat: body.lat, lng: body.lng } } : {}),
      },
      $push: { statusHistory: { status: 'delivered', at: now, note: direct ? 'Delivered by rider without OTP' : 'Delivered by rider (OTP verified)' } },
    },
    { new: true },
  ).select('_id').lean();
  if (!updated) throw new ApiError(409, 'This order was already marked delivered.');
  // The rider earns their delivery pay the moment the order is handed over.
  await creditDeliveryEarning(order._id).catch(() => undefined);
  // Sellers earn their net (item sales minus commission) on the same delivery.
  await creditSellerEarnings(order._id).catch(() => undefined);
  // The customer earns their shopping coins (and a friend who referred them is paid on their first order).
  await awardOrderCoins(order._id).catch(() => undefined);
  const result = await Order.findById(order._id).select('-statusHistory -deliveryOtp').populate('shop', 'name').populate('user', 'name phone').lean();
  // Cash on delivery: pause the rider once their unsubmitted cash crosses the limit.
  if (order.paymentMethod === 'cod') await autoPauseIfOverLimit(req.user!.id);
  ok(res, result);
});

/**
 * The rider drops a delivery they accepted: it goes back to "ready for pickup"
 * for another rider, and counts against this rider in the admin panel.
 */
export const cancelOrder = asyncHandler(async (req, res) => {
  const { reason } = req.body as { reason?: string };
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, rider: req.user!.id, status: 'out_for_delivery' },
    {
      $set: { status: 'ready_for_pickup' },
      $unset: { rider: 1, riderLocation: 1, pickedUpAt: 1 },
      $push: { statusHistory: { status: 'ready_for_pickup', at: new Date(), note: `Rider cancelled${reason ? `: ${reason}` : ''}` } },
    },
    { new: true },
  );
  if (!order) throw new ApiError(404, 'Active delivery not found');
  await User.updateOne({ _id: req.user!.id }, { $inc: { riderCancelCount: 1 } });
  ok(res, { message: 'Delivery cancelled. The order is back in the pickup queue.' });
});
/**
 * The rider app reports its position every few seconds while it has a parcel.
 * It is written onto each order the rider is carrying so the customer's order
 * page can show where the delivery is.
 */
export const updateLocation = asyncHandler(async (req, res) => {
  const { lat, lng } = req.body as { lat: number; lng: number };
  const result = await Order.updateMany(
    { rider: req.user!.id, status: 'out_for_delivery' },
    { $set: { riderLocation: { lat, lng, at: new Date() } } },
  );
  // Reaching the order's own warehouse (the one the customer was shown) counts as the pickup.
  const waiting = await Order.find({ rider: req.user!.id, status: 'out_for_delivery', pickedUpAt: { $exists: false } }).select('shop pickupShop').populate('shop', 'location').populate('pickupShop', 'location').lean();
  const here = waiting.filter((o) => {
    const c = ((o.pickupShop ?? o.shop) as unknown as { location?: { coordinates?: [number, number] } } | null)?.location?.coordinates;
    return c && haversineKm(lat, lng, c[1], c[0]) <= PICKUP_RADIUS_KM;
  }).map((o) => o._id);
  if (here.length) await Order.updateMany({ _id: { $in: here }, pickedUpAt: { $exists: false } }, { $set: { pickedUpAt: new Date() } });
  ok(res, { updated: result.modifiedCount, pickedUp: here.length });
});

/** Within this distance of the warehouse the rider is taken to be collecting the parcel. */
const PICKUP_RADIUS_KM = 0.25;

/** The rider says they have the parcel: navigation now goes straight to the customer. */
export const pickedUp = asyncHandler(async (req, res) => {
  const mine = { _id: req.params.id, rider: req.user!.id, status: 'out_for_delivery' };
  await Order.updateOne({ ...mine, pickedUpAt: { $exists: false } }, { $set: { pickedUpAt: new Date() } });
  const order = await Order.findOne(mine).select('pickedUpAt').lean();
  if (!order) throw new ApiError(404, 'Active delivery not found');
  ok(res, { pickedUpAt: order.pickedUpAt });
});

/** Shortest-road km (and the road itself) from the rider's position to a place, e.g. the customer. Never a straight line. */
export const roadDistance = asyncHandler(async (req, res) => {
  const { fromLat, fromLng, toLat, toLng } = req.query as unknown as { fromLat: number; fromLng: number; toLat: number; toLng: number };
  const r = await roadRoute({ lat: fromLat, lng: fromLng }, { lat: toLat, lng: toLng });
  ok(res, { km: Math.round(r.km * 10) / 10, road: r.road });
});

/**
 * The route the rider is sent on: the shortest road, with a few points along it. A map app given those as
 * stops follows this same road, so "Navigate" shows the same route and km as everywhere else.
 */
export const route = asyncHandler(async (req, res) => {
  const { fromLat, fromLng, toLat, toLng } = req.query as unknown as { fromLat: number; fromLng: number; toLat: number; toLng: number };
  const r = await roadRoute({ lat: fromLat, lng: fromLng }, { lat: toLat, lng: toLng });
  ok(res, { km: Math.round(r.km * 10) / 10, road: r.road, points: r.points, waypoints: r.points ? waypointsAlong(r.points, 3) : [] });
});
