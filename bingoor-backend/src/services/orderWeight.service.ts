import { Types } from 'mongoose';
import { Product } from '../models/Product';

type ItemLike = { product?: Types.ObjectId | string | null; quantity: number; weightGrams?: number | null };
type OrderLike = { items?: ItemLike[]; totalWeightGrams?: number | null };

/**
 * For the admin / warehouse screens only: an order placed before its products had a weight shows "—".
 * Fill each missing line from the product's weight as it is now, and the order total from the lines.
 * Nothing is saved; customers never get these fields.
 */
export async function withOrderWeights<T extends OrderLike>(orders: T[]): Promise<T[]> {
  const missing = new Set<string>();
  for (const o of orders) for (const i of o.items ?? []) if (!(Number(i.weightGrams) > 0) && i.product) missing.add(String(i.product));
  const weights = new Map<string, number>();
  if (missing.size) {
    const rows = await Product.find({ _id: { $in: [...missing] }, weightGrams: { $gt: 0 } }).select('weightGrams').lean();
    for (const r of rows) weights.set(String(r._id), Number(r.weightGrams));
  }
  for (const o of orders) {
    let total = 0;
    for (const i of o.items ?? []) {
      if (!(Number(i.weightGrams) > 0) && i.product && weights.has(String(i.product))) i.weightGrams = weights.get(String(i.product));
      if (Number(i.weightGrams) > 0) total += Number(i.weightGrams) * i.quantity;
    }
    if (total > 0) o.totalWeightGrams = total;
  }
  return orders;
}
