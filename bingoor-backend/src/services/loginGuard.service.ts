import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';

/** Wrong passwords in a row before the account is locked, and how long the lock lasts. */
export const MAX_FAILED_LOGINS = 10;
export const LOCK_MINUTES = 15;
const LOCK_MS = LOCK_MINUTES * 60000;

// used when no account matches, so unknown phones take as long as wrong passwords
const DUMMY_HASH = bcrypt.hashSync('bingoor-no-such-account', 10);

// unknown names are counted too, so "locked" doesn't reveal which numbers are registered
const unknownTries = new Map<string, { count: number; until: number }>();
const MAX_UNKNOWN_TRACKED = 50000;

const lockedMessage = (untilMs: number) => {
  const minutes = Math.max(1, Math.ceil((untilMs - Date.now()) / 60000));
  return `Too many wrong passwords. For your safety this account is locked - try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
};

function failUnknown(key: string, invalidMessage: string): never {
  const now = Date.now();
  let entry = unknownTries.get(key);
  if (!entry || entry.until <= now) entry = { count: 0, until: now + LOCK_MS };
  if (entry.count >= MAX_FAILED_LOGINS) throw new ApiError(429, lockedMessage(entry.until));
  entry.count += 1;
  if (unknownTries.size >= MAX_UNKNOWN_TRACKED) unknownTries.clear();
  unknownTries.set(key, entry);
  if (entry.count >= MAX_FAILED_LOGINS) throw new ApiError(429, lockedMessage(entry.until));
  throw new ApiError(401, invalidMessage);
}

type LoginUser = {
  _id: Types.ObjectId;
  comparePassword(candidate: string): Promise<boolean>;
};

/**
 * Check a password with lockout: after MAX_FAILED_LOGINS wrong tries in a row,
 * every attempt (even correct) is refused for LOCK_MINUTES. The per-IP limit
 * handles one machine, this handles many hitting one account.
 * `key` is the normalised sign-in name, used to count tries on names with no account.
 */
export async function verifyLoginPassword<T extends LoginUser>(
  user: T | null,
  password: string,
  invalidMessage: string,
  key: string,
  /** A second step (admin authenticator code): returns an error to send back, or null. Counts as a failed try. */
  secondStep?: (user: T) => Promise<ApiError | null>,
): Promise<T> {
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    failUnknown(key, invalidMessage);
  }
  const now = new Date();
  const unlocked = { $or: [{ lockUntil: { $exists: false } }, { lockUntil: null }, { lockUntil: { $lte: now } }] };
  // count before comparing so parallel guesses can't all get in under the limit;
  // locked accounts skip the compare
  const reserved = await User.findOneAndUpdate(
    { _id: user._id, ...unlocked },
    [
      {
        $set: {
          failedLogins: {
            $add: [{ $cond: [{ $and: [{ $eq: [{ $type: '$lockUntil' }, 'date'] }, { $lte: ['$lockUntil', now] }] }, 0, { $ifNull: ['$failedLogins', 0] }] }, 1],
          },
          lockUntil: '$$REMOVE',
        },
      },
    ],
    { new: true, projection: { failedLogins: 1 } },
  ).lean();
  if (!reserved) {
    const current = await User.findById(user._id, { lockUntil: 1 }).lean();
    throw new ApiError(429, lockedMessage(current?.lockUntil ? new Date(current.lockUntil).getTime() : Date.now() + LOCK_MS));
  }
  let failure = new ApiError(401, invalidMessage);
  if (await user.comparePassword(password)) {
    const second = secondStep ? await secondStep(user) : null;
    if (!second) {
      await User.updateOne({ _id: user._id, ...unlocked }, { $unset: { failedLogins: 1, lockUntil: 1 } });
      return user;
    }
    failure = second;
  }
  if ((reserved.failedLogins ?? 0) >= MAX_FAILED_LOGINS) {
    const until = new Date(Date.now() + LOCK_MS);
    await User.updateOne({ _id: user._id }, { $set: { lockUntil: until }, $unset: { failedLogins: 1 } });
    throw new ApiError(429, lockedMessage(until.getTime()));
  }
  throw failure;
}
