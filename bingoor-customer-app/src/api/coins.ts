import { ApiEnvelope } from '../types';
import { api } from './client';

export interface CoinsSummary {
  balance: number;
  /** The customer's own shareable referral code. */
  code: string;
  /** How many friends have used it. */
  referred: number;
  /** True once this customer has entered a friend's code (it can be used only once). */
  usedCode: boolean;
  rules: { signupCoins: number; referrerCoins: number; firstOrderCoins: number; orderCoins: number; videoUrl: string; moreVideosUrl: string };
  history: { kind: string; amount: number; note?: string; createdAt: string }[];
}

export async function fetchCoins(): Promise<CoinsSummary> {
  const { data } = await api.get<ApiEnvelope<CoinsSummary>>('/coins');
  return data.data;
}

/** Enter a friend's referral code: the welcome coins arrive at once. */
export async function applyReferralCode(code: string): Promise<{ coins: number; balance: number }> {
  const { data } = await api.post<ApiEnvelope<{ coins: number; balance: number }>>('/coins/referral', { code });
  return data.data;
}
