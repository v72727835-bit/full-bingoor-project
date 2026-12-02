import { api } from '../lib/client';

export interface CoinsSummary {
  balance: number;
  code: string;
  referred: number;
  usedCode: boolean;
  rules: { signupCoins: number; referrerCoins: number; firstOrderCoins: number; orderCoins: number; videoUrl: string; moreVideosUrl: string };
  history: { kind: string; amount: number; note?: string; createdAt: string }[];
  referralCoins?: number;
  friends?: { name: string; joinedAt?: string; shopped: boolean }[];
  /** Coins earned since the rain was last shown. */
  unseen?: number;
}

export const fetchCoins = async (): Promise<CoinsSummary> => (await api.get('/coins')).data.data;
export const applyReferralCode = async (code: string): Promise<{ coins: number; balance: number }> => (await api.post('/coins/referral', { code })).data.data;
export const markCoinsSeen = async (): Promise<void> => {
  await api.post('/coins/seen');
};
