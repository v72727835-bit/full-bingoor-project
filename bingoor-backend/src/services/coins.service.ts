import { Types } from 'mongoose';
import { CoinKind, CoinTxn } from '../models/CoinTxn';
import { Order } from '../models/Order';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { loadSettings } from './settings.service';

/**
 * Gold coins. A customer earns them three ways:
 *  - entering a friend's referral code: the welcome coins (50),
 *  - the friend who shared the code: a bonus when it is used (100) and another when the new customer's FIRST order is delivered (100),
 *  - every delivered order of their own (50).
 * The amounts are set in the admin panel. Each award is one CoinTxn, protected by a unique index, so it can only ever happen once.
 */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to misread when shared

export const COIN_DEFAULTS = { signupCoins: 50, referrerCoins: 100, firstOrderCoins: 100, orderCoins: 50 };

export async function coinRules() {
  const { settings } = await loadSettings();
  const c = settings.coins;
  return {
    signupCoins: c?.signupCoins ?? COIN_DEFAULTS.signupCoins,
    referrerCoins: c?.referrerCoins ?? COIN_DEFAULTS.referrerCoins,
    firstOrderCoins: c?.firstOrderCoins ?? COIN_DEFAULTS.firstOrderCoins,
    orderCoins: c?.orderCoins ?? COIN_DEFAULTS.orderCoins,
    videoUrl: c?.videoUrl ?? '',
    moreVideosUrl: c?.moreVideosUrl ?? '',
  };
}

const makeCode = () => Array.from({ length: 7 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
export const normaliseCode = (code?: string) => (code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The customer's own referral code; made (once) the first time it is asked for. */
export async function ensureReferralCode(userId: Types.ObjectId | string): Promise<string> {
  const existing = await User.findById(userId).select('referralCode').lean();
  if (!existing) throw new ApiError(404, 'User not found');
  if (existing.referralCode) return existing.referralCode;
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = makeCode();
    if (await User.exists({ referralCode: code })) continue;
    // Only set it if still empty, so two requests at once end with the same code.
    const set = await User.findOneAndUpdate({ _id: userId, referralCode: { $exists: false } }, { $set: { referralCode: code } }, { new: true }).select('referralCode').lean();
    if (set?.referralCode) return set.referralCode;
    const again = await User.findById(userId).select('referralCode').lean();
    if (again?.referralCode) return again.referralCode;
  }
  throw new ApiError(503, 'Could not make a referral code right now. Please try again.');
}

/** Adds coins exactly once: the unique index on the CoinTxn decides, then the balance moves. Returns true when it was new. */
async function award(user: Types.ObjectId | string, kind: CoinKind, amount: number, extra: { order?: Types.ObjectId; from?: Types.ObjectId; note?: string } = {}): Promise<boolean> {
  if (amount <= 0) return false;
  try {
    await CoinTxn.create({ user, kind, amount, ...extra });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return false; // already awarded
    throw err;
  }
  await User.updateOne({ _id: user }, { $inc: { coins: amount } });
  return true;
}

/** A customer enters a friend's code: they get the welcome coins, the friend gets a bonus. Once per customer, never their own code. */
export async function applyReferralCode(userId: string, rawCode: string) {
  const code = normaliseCode(rawCode);
  if (code.length < 4) throw new ApiError(400, 'Enter a valid referral code.');
  const me = await User.findById(userId).select('referralCode referredBy').lean();
  if (!me) throw new ApiError(404, 'User not found');
  if (me.referredBy) throw new ApiError(409, 'You have already used a referral code.');
  const owner = await User.findOne({ referralCode: code, isActive: true, deletedAt: { $exists: false } }).select('_id').lean();
  if (!owner) throw new ApiError(404, 'This referral code does not exist. Check it and try again.');
  if (String(owner._id) === String(userId)) throw new ApiError(400, 'You cannot use your own referral code.');

  // Claim it atomically: two taps can never both pass.
  const claimed = await User.findOneAndUpdate({ _id: userId, referredBy: { $exists: false } }, { $set: { referredBy: owner._id, referredAt: new Date() } }, { new: true }).select('_id').lean();
  if (!claimed) throw new ApiError(409, 'You have already used a referral code.');

  const rules = await coinRules();
  await award(userId, 'referral_bonus', rules.signupCoins, { from: owner._id, note: 'Welcome coins for using a referral code' });
  await award(owner._id, 'referrer_bonus', rules.referrerCoins, { from: new Types.ObjectId(userId), note: 'A friend used your referral code' });
  const balance = (await User.findById(userId).select('coins').lean())?.coins ?? 0;
  return { coins: rules.signupCoins, balance };
}

const ENDED = ['cancelled', 'rejected'];

/**
 * A customer's shopping: 50 coins the moment the order is placed (once per checkout, however many warehouses
 * fill it), and on their very first shopping a bonus for whoever referred them. Safe to call again (placed,
 * delivered...): the award is keyed on the checkout's first order, so it is paid only once.
 */
export async function awardOrderCoins(orderId: Types.ObjectId | string): Promise<void> {
  const order = await Order.findById(orderId).select('user status checkoutId').lean();
  if (!order || !order.user || ENDED.includes(order.status)) return;
  const first = await Order.findOne({ checkoutId: order.checkoutId, user: order.user }).sort({ _id: 1 }).select('_id').lean();
  const key = (first?._id ?? order._id) as Types.ObjectId;
  const rules = await coinRules();
  await award(order.user, 'order_reward', rules.orderCoins, { order: key, note: 'Shopping reward' });

  const buyer = await User.findById(order.user).select('referredBy').lean();
  if (!buyer?.referredBy) return;
  // Only the customer's very first shopping pays the friend: no earlier checkout that is still standing.
  const earlier = await Order.exists({ user: order.user, checkoutId: { $ne: order.checkoutId }, status: { $nin: ENDED }, _id: { $lt: key } });
  if (!earlier) await award(buyer.referredBy, 'first_order_bonus', rules.firstOrderCoins, { order: key, from: order.user as Types.ObjectId, note: "A friend's first shopping" });
}

/** When every order of a checkout ends up cancelled or rejected, the coins it earned are taken back. */
export async function revokeCheckoutCoins(orderId: Types.ObjectId | string): Promise<void> {
  const order = await Order.findById(orderId).select('checkoutId user').lean();
  if (!order?.checkoutId) return;
  const all = await Order.find({ checkoutId: order.checkoutId, user: order.user }).select('_id status').lean();
  if (!all.length || all.some((o) => !ENDED.includes(o.status))) return;
  const txns = await CoinTxn.find({ kind: { $in: ['order_reward', 'first_order_bonus'] }, order: { $in: all.map((o) => o._id) } }).lean();
  for (const t of txns) {
    const gone = await CoinTxn.deleteOne({ _id: t._id });
    if (gone.deletedCount) await User.updateOne({ _id: t.user }, [{ $set: { coins: { $max: [0, { $subtract: [{ $ifNull: ['$coins', 0] }, t.amount] }] } } }]);
  }
}

/** Coins earned since the customer last saw the rain (shown the next time they open their account). */
async function unseenCoins(userId: string, seenAt?: Date | null): Promise<number> {
  const [row] = await CoinTxn.aggregate<{ n: number }>([
    { $match: { user: new Types.ObjectId(userId), ...(seenAt ? { createdAt: { $gt: seenAt } } : {}) } },
    { $group: { _id: null, n: { $sum: '$amount' } } },
  ]);
  return row?.n ?? 0;
}

/** The rain has been shown: nothing earned so far rains again. */
export async function markCoinsSeen(userId: string): Promise<void> {
  await User.updateOne({ _id: userId }, { $set: { coinsSeenAt: new Date() } });
}

export async function coinsSummary(userId: string) {
  const [code, rules, user, friends, history, fromFriends] = await Promise.all([
    ensureReferralCode(userId),
    coinRules(),
    User.findById(userId).select('coins referredBy coinsSeenAt').lean(),
    User.find({ referredBy: userId }).sort({ referredAt: -1 }).limit(200).select('name referredAt').lean(),
    CoinTxn.find({ user: userId }).sort({ createdAt: -1 }).limit(50).select('kind amount note createdAt').lean(),
    CoinTxn.aggregate<{ n: number }>([
      { $match: { user: new Types.ObjectId(userId), kind: { $in: ['referrer_bonus', 'first_order_bonus'] } } },
      { $group: { _id: null, n: { $sum: '$amount' } } },
    ]),
  ]);
  const firstDone = new Set(
    (await CoinTxn.find({ user: userId, kind: 'first_order_bonus' }).select('from').lean()).map((t) => String(t.from)),
  );
  return {
    balance: user?.coins ?? 0,
    code,
    referred: friends.length,
    usedCode: !!user?.referredBy,
    rules,
    history,
    /** Coins from referrals (friends using the code and their first shopping). */
    referralCoins: fromFriends[0]?.n ?? 0,
    /** Friends who used the code: first name only, when, and whether their first shopping has happened. */
    friends: friends.map((f) => ({ name: (f.name ?? '').trim().split(/\s+/)[0] || 'Friend', joinedAt: f.referredAt, shopped: firstDone.has(String(f._id)) })),
    /** Coins earned since the rain was last shown: the account page rains this many and then marks them seen. */
    unseen: await unseenCoins(userId, user?.coinsSeenAt),
  };
}

/** Admin: who used whose code, with phone numbers, and what has been paid out. */
export async function listReferrals(limit = 200) {
  const people = await User.find({ referredBy: { $exists: true } }).sort({ referredAt: -1 }).limit(limit).select('name phone referredBy referredAt').lean();
  const referrerIds = [...new Set(people.map((p) => String(p.referredBy)))];
  const referrers = await User.find({ _id: { $in: referrerIds } }).select('name phone referralCode').lean();
  const byId = new Map(referrers.map((r) => [String(r._id), r]));
  const firstBonus = await CoinTxn.find({ kind: 'first_order_bonus', from: { $in: people.map((p) => p._id) } }).select('from').lean();
  const paidFirst = new Set(firstBonus.map((t) => String(t.from)));
  return people.map((p) => {
    const r = byId.get(String(p.referredBy));
    return {
      _id: String(p._id),
      name: p.name,
      phone: p.phone,
      usedAt: p.referredAt,
      referrer: r ? { name: r.name, phone: r.phone, code: r.referralCode } : null,
      firstOrderBonusPaid: paidFirst.has(String(p._id)),
    };
  });
}
