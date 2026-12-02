import { Types } from 'mongoose';
import { Order } from '../models/Order';
import { Product } from '../models/Product';
import { Review } from '../models/Review';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { round2 } from '../utils/helpers';
import { created, ok, pageMeta } from '../utils/response';

async function recomputeProductRating(productId: Types.ObjectId | string) {
  const [agg] = await Review.aggregate<{ avg: number; count: number }>([
    { $match: { product: new Types.ObjectId(String(productId)) } },
    { $group: { _id: '$product', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  await Product.updateOne(
    { _id: productId },
    // Point 23: keep the admin's shown rating/ratingCount untouched; store the
    // real figures separately so a single genuine review never replaces them.
    { $set: { realRating: agg ? round2(agg.avg) : 0, realRatingCount: agg?.count ?? 0 } },
  );
}

export const listReviews = asyncHandler(async (req, res) => {
  const { page, limit } = req.query as unknown as { page: number; limit: number };
  const filter = { product: req.params.id };

  const [reviews, total, breakdown] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('user', 'name avatar')
      .lean(),
    Review.countDocuments(filter),
    Review.aggregate<{ _id: number; count: number }>([
      { $match: { product: new Types.ObjectId(req.params.id) } },
      { $group: { _id: '$rating', count: { $sum: 1 } } },
    ]),
  ]);

  // { "5": 12, "4": 3, "3": 0, ... }
  const stars: Record<string, number> = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
  breakdown.forEach((b) => (stars[String(b._id)] = b.count));

  ok(res, { reviews, breakdown: stars }, pageMeta(page, limit, total));
});

/** Create or update the logged-in customer's review. Only allowed after receiving the product. */
export const upsertReview = asyncHandler(async (req, res) => {
  const { id: productId } = req.params;
  const userId = req.user!.id;

  const bought = await Order.exists({ user: userId, status: 'delivered', 'items.product': productId });
  if (!bought) throw new ApiError(403, 'You can review a product only after it has been delivered to you');

  const review = await Review.findOneAndUpdate(
    { user: userId, product: productId },
    { $set: { rating: req.body.rating, comment: req.body.comment } },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true },
  );
  await recomputeProductRating(productId);
  created(res, review);
});

export const deleteReview = asyncHandler(async (req, res) => {
  const review = await Review.findOneAndDelete({ _id: req.params.id, user: req.user!.id });
  if (!review) throw new ApiError(404, 'Review not found');
  await recomputeProductRating(review.product);
  ok(res, { message: 'Review deleted' });
});

/**
 * The app's "How was your order?" prompt: the customer's latest delivered order (last 30 days) that still has
 * products they have not rated. Null when there is nothing left to rate, so the prompt stops by itself.
 */
export const orderToRate = asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const since = new Date(Date.now() - 30 * 24 * 3600_000);
  const orders = await Order.find({ user: userId, status: 'delivered', deliveredAt: { $gte: since } })
    .sort({ deliveredAt: -1 })
    .limit(5)
    .select('orderNumber items.product items.name items.image items.icon deliveredAt')
    .lean();
  const ids = [...new Set(orders.flatMap((o) => o.items.map((i) => String(i.product))))];
  const rated = new Set((await Review.find({ user: userId, product: { $in: ids } }).select('product').lean()).map((r) => String(r.product)));
  const order = orders.find((o) => o.items.some((i) => !rated.has(String(i.product))));
  if (!order) return ok(res, null);
  ok(res, {
    _id: order._id,
    orderNumber: order.orderNumber,
    items: order.items.filter((i) => !rated.has(String(i.product))).slice(0, 8).map((i) => ({ productId: i.product, name: i.name, image: i.image ?? i.icon })),
  });
});
