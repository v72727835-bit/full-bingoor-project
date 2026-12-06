import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';

/** Wrong passwords in a row before the account is locked, and how long the lock lasts. */
export const MAX_FAILED_LOGINS = 10;
export const LOCK_MINUTES = 15;

// Compared against when no account matches, so a wrong phone number takes as long
// to answer as a wrong password and the answer time does not reveal who has an account.
const DUMMY_HASH = bcrypt.hashSync('bingoor-no-such-account', 10);

/**
 * Checks a sign-in password and guards the account against password guessing: after
 * MAX_FAILED_LOGINS wrong passwords in a row it refuses every attempt (even the right
 * password) for LOCK_MINUTES. The per-IP limit stops one machine; this stops many
 * machines sharing the work against one account.
 */
type LoginUser = {
  _id: Types.ObjectId;
  failedLogins?: number;
  lockUntil?: Date;
  comparePassword(candidate: string): Promise<boolean>;
};

export async function verifyLoginPassword<T extends LoginUser>(user: T | null, password: string, invalidMessage: string): Promise<T> {
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw new ApiError(401, invalidMessage);
  }
  const lockedUntil = user.lockUntil ? new Date(user.lockUntil).getTime() : 0;
  if (lockedUntil > Date.now()) {
    const minutes = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60000));
    throw new ApiError(429, `Too many wrong passwords. For your safety this account is locked - try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
  }
  if (await user.comparePassword(password)) {
    if (user.failedLogins || user.lockUntil) {
      await User.updateOne({ _id: user._id }, { $unset: { failedLogins: 1, lockUntil: 1 } });
    }
    return user;
  }
  // Counted atomically, so parallel guesses cannot slip past the limit.
  const counted = await User.findOneAndUpdate(
    { _id: user._id },
    { $inc: { failedLogins: 1 } },
    { new: true, projection: { failedLogins: 1 } },
  ).lean();
  if ((counted?.failedLogins ?? 0) >= MAX_FAILED_LOGINS) {
    await User.updateOne(
      { _id: user._id },
      { $set: { lockUntil: new Date(Date.now() + LOCK_MINUTES * 60000) }, $unset: { failedLogins: 1 } },
    );
    throw new ApiError(429, `Too many wrong passwords. For your safety this account is locked - try again in ${LOCK_MINUTES} minutes.`);
  }
  throw new ApiError(401, invalidMessage);
}
