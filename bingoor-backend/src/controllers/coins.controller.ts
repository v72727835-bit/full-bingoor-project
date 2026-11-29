import { applyReferralCode, coinsSummary } from '../services/coins.service';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';

/** The customer's coins page: balance, their own referral code, the amounts, the video links and the history. */
export const getCoins = asyncHandler(async (req, res) => {
  ok(res, await coinsSummary(req.user!.id));
});

/** The customer enters a friend's referral code. */
export const useReferralCode = asyncHandler(async (req, res) => {
  ok(res, await applyReferralCode(req.user!.id, (req.body as { code: string }).code));
});
