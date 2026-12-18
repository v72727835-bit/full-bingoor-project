import { ApiEnvelope, EarningsSummary, PayoutAccount, RiderOrder, RiderProfile, RiderWallet, WalletTxn } from '../types';
import { api } from './client';

export async function fetchRiderOrders(status?: 'ready_for_pickup' | 'out_for_delivery' | 'delivered'): Promise<RiderOrder[]> {
  const { data } = await api.get<ApiEnvelope<RiderOrder[]>>('/rider/orders', { params: { page: 1, limit: 50, status } });
  return data.data;
}

/** Road km from the rider to a place; `road` is false for an estimate. */
export async function fetchRoadKm(from: { latitude: number; longitude: number }, to: { lat: number; lng: number }): Promise<{ km: number; road: boolean }> {
  const { data } = await api.get<ApiEnvelope<{ km: number; road: boolean }>>('/rider/road-distance', {
    params: { fromLat: from.latitude, fromLng: from.longitude, toLat: to.lat, toLng: to.lng },
  });
  return data.data;
}

/** Shortest road to a place plus a few waypoints so map apps follow the same road. */
export async function fetchRoute(from: { latitude: number; longitude: number }, to: { lat: number; lng: number }): Promise<{ km: number; road: boolean; waypoints: { lat: number; lng: number }[] }> {
  const { data } = await api.get<ApiEnvelope<{ km: number; road: boolean; waypoints: { lat: number; lng: number }[] }>>('/rider/route', {
    params: { fromLat: from.latitude, fromLng: from.longitude, toLat: to.lat, toLng: to.lng },
  });
  return data.data;
}

/** Cash in hand, delivered and cancelled counts, and the bell messages. */
export async function fetchRiderProfile(): Promise<RiderProfile> {
  const { data } = await api.get<ApiEnvelope<RiderProfile>>('/rider/me');
  return data.data;
}

export async function acceptRiderOrder(id: string): Promise<RiderOrder> {
  const { data } = await api.post<ApiEnvelope<RiderOrder>>(`/rider/orders/${id}/accept`);
  return data.data;
}

/** Parcel picked up at the warehouse; route goes straight to the customer from now on. */
export async function markPickedUp(id: string): Promise<void> {
  await api.post(`/rider/orders/${id}/picked-up`);
}

/** Live position while carrying a parcel, so the customer can follow the delivery. */
export async function sendRiderLocation(lat: number, lng: number): Promise<void> {
  await api.post('/rider/location', { lat, lng });
}

export async function deliverRiderOrder(id: string, otp?: string, at?: { latitude: number; longitude: number } | null): Promise<RiderOrder> {
  // no OTP: send the rider's position so the hand-over can be audited
  const body = otp ? { otp } : { direct: true, ...(at ? { lat: at.latitude, lng: at.longitude } : {}) };
  const { data } = await api.post<ApiEnvelope<RiderOrder>>(`/rider/orders/${id}/deliver`, body);
  return data.data;
}

/** Hands an accepted order back to the pickup pool. Counted against the rider. */
export async function cancelRiderOrder(id: string, reason?: string): Promise<RiderOrder> {
  const { data } = await api.post<ApiEnvelope<RiderOrder>>(
    `/rider/orders/${id}/cancel`,
    reason ? { reason } : {},
  );
  return data.data;
}

/* ---------------- earnings wallet ---------------- */

export async function fetchWallet(): Promise<RiderWallet> {
  const { data } = await api.get<ApiEnvelope<RiderWallet>>('/rider/wallet');
  return data.data;
}

export async function fetchWalletTxns(page = 1, kind?: WalletTxn['kind']): Promise<WalletTxn[]> {
  const { data } = await api.get<ApiEnvelope<WalletTxn[]>>('/rider/wallet/txns', { params: { page, limit: 30, kind } });
  return data.data;
}

export async function fetchEarnings(days = 14): Promise<EarningsSummary> {
  const { data } = await api.get<ApiEnvelope<EarningsSummary>>('/rider/earnings', { params: { days } });
  return data.data;
}

export async function savePayoutAccount(body: PayoutAccount): Promise<PayoutAccount> {
  const { data } = await api.post<ApiEnvelope<PayoutAccount>>('/rider/wallet/account', body);
  return data.data;
}

export async function requestWithdraw(amount: number, method: 'upi' | 'bank'): Promise<WalletTxn> {
  const { data } = await api.post<ApiEnvelope<WalletTxn>>('/rider/wallet/withdraw', { amount, method });
  return data.data;
}

export async function submitCash(amount?: number): Promise<WalletTxn> {
  const { data } = await api.post<ApiEnvelope<WalletTxn>>('/rider/wallet/cash-submit', amount ? { amount } : {});
  return data.data;
}

/** Deletes this delivery partner's account; refused (409, with the reason) while anything is still owed. */
export async function deleteMyAccount(password: string): Promise<void> {
  await api.post('/rider/me/delete', { password });
}
