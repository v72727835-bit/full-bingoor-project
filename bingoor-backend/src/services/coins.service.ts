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

/** Called when an order is delivered: 50 coins for the customer, and (first order only) a bonus for whoever referred them. Safe to call twice. */
export async function awardOrderCoins(orderId: Types.ObjectId | string): Promise<void> {
  const order = await Order.findById(orderId).select('user status').lean();
  if (!order || order.status !== 'delivered' || !order.user) return;
  const rules = await coinRules();
  await award(order.user, 'order_reward', rules.orderCoins, { order: order._id, note: 'Shopping reward' });

  const buyer = await User.findById(order.user).select('referredBy').lean();
  if (!buyer?.referredBy) return;
  // Only the customer's very first delivered order pays the friend (one delivered order in total, and it is this one).
  const delivered = await Order.countDocuments({ user: order.user, status: 'delivered' });
  if (delivered === 1) await award(buyer.referredBy, 'first_order_bonus', rules.firstOrderCoins, { order: order._id, from: order.user as Types.ObjectId, note: "A friend's first order was delivered" });
}

export async function coinsSummary(userId: string) {
  const [code, rules, user, referred, history] = await Promise.all([
    ensureReferralCode(userId),
    coinRules(),
    User.findById(userId).select('coins referredBy').lean(),
    User.countDocuments({ referredBy: userId }),
    CoinTxn.find({ user: userId }).sort({ createdAt: -1 }).limit(50).select('kind amount note createdAt').lean(),
  ]);
  return { balance: user?.coins ?? 0, code, referred, usedCode: !!user?.referredBy, rules, history };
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
