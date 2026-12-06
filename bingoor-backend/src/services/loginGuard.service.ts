import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';

/** Wrong passwords in a row before the account is locked, and how long the lock lasts. */
export const MAX_FAILED_LOGINS = 10;
export const LOCK_MINUTES = 15;
const LOCK_MS = LOCK_MINUTES * 60000;

// Compared against when no account matches, so a wrong phone number takes as long
// to answer as a wrong password and the answer time does not reveal who has an account.
const DUMMY_HASH = bcrypt.hashSync('bingoor-no-such-account', 10);

// Unknown sign-in names are counted too, so they lock the same way a real account does
// and a "locked" answer does not reveal which numbers are registered.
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
 * Checks a sign-in password and guards the account against password guessing: after
 * MAX_FAILED_LOGINS wrong passwords in a row it refuses every attempt (even the right
 * password) for LOCK_MINUTES. The per-IP limit stops one machine; this stops many
 * machines sharing the work against one account. `key` is the sign-in name as typed
 * (normalised), used to count tries at names that have no account.
 */
export async function verifyLoginPassword<T extends LoginUser>(user: T | null, password: string, invalidMessage: string, key: string): Promise<T> {
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    failUnknown(key, invalidMessage);
  }
  const now = new Date();
  const unlocked = { $or: [{ lockUntil: { $exists: false } }, { lockUntil: null }, { lockUntil: { $lte: now } }] };
  // Each try is counted before the password is checked, so parallel guesses cannot
  // all slip in under the limit; a locked account is refused without a compare.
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
  if (await user.comparePassword(password)) {
    await User.updateOne({ _id: user._id, ...unlocked }, { $unset: { failedLogins: 1, lockUntil: 1 } });
    return user;
  }
  if ((reserved.failedLogins ?? 0) >= MAX_FAILED_LOGINS) {
    const until = new Date(Date.now() + LOCK_MS);
    await User.updateOne({ _id: user._id }, { $set: { lockUntil: until }, $unset: { failedLogins: 1 } });
    throw new ApiError(429, lockedMessage(until.getTime()));
  }
  throw new ApiError(401, invalidMessage);
}
