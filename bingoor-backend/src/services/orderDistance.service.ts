import { Types } from 'mongoose';
import { Order } from '../models/Order';
import { Shop } from '../models/Shop';
import { roadLegs } from './roadDistance.service';


/** Version tag for saved km: shortest road. 1 = straight line; unmarked/fastest road get re-measured. */
export const ROUTE_VERSION = 3; // 3 = Google-first shortest route, warehouse -> customer

/**
 * Order km by road, warehouse -> delivery pin. Old straight-line km is re-measured
 * by road the first time it's needed and saved, so pay and screens match the map.
 * If the road service fails we use an estimate for now (not saved).
 * Null when pins are unknown.
 */
export async function ensureRoadKm(orderId: Types.ObjectId | string): Promise<number | null> {
  const order = await Order.findById(orderId).select('shop address distanceKm distanceV').lean();
  if (!order) return null;
  if (order.distanceV === ROUTE_VERSION && order.distanceKm) return order.distanceKm;
  const dest = order.address?.location;
  const shop = await Shop.findById(order.shop).select('location').lean();
  const c = shop?.location?.coordinates;
  if (!dest?.lat || !dest?.lng || !c || c.length < 2) return order.distanceKm ?? null;
  const [leg] = await roadLegs({ lat: c[1], lng: c[0] }, [{ lat: dest.lat, lng: dest.lng }]); // warehouse -> customer
  if (leg.road) await Order.updateOne({ _id: order._id }, { $set: { distanceKm: leg.km, distanceRoad: true, distanceV: ROUTE_VERSION } });
  return leg.km;
}
