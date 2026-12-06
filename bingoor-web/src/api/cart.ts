import { api } from '../lib/client';
import * as n from '../lib/normalize';
import { CartView, Quote, SlotKey } from '../lib/types';

export const fetchCart = async (): Promise<CartView> => {
  const { data } = await api.get('/cart');
  return n.cart(data.data);
};

export const addCartItem = async (productId: string, quantity = 1): Promise<CartView> => {
  const { data } = await api.post('/cart/items', { productId, quantity });
  return n.cart(data.data);
};

export const updateCartItem = async (productId: string, quantity: number): Promise<CartView> => {
  const { data } = await api.patch(`/cart/items/${productId}`, { quantity });
  return n.cart(data.data);
};

export const removeCartItem = async (productId: string): Promise<CartView> => {
  const { data } = await api.delete(`/cart/items/${productId}`);
  return n.cart(data.data);
};

export const clearCart = async (): Promise<CartView> => {
  const { data } = await api.delete('/cart');
  return n.cart(data.data);
};

/** Delivery cost for this basket and address: handling, delivery, 2h charge, COD rules. */
export const fetchQuote = async (params: { addressId?: string; slot: SlotKey; paymentMethod?: 'cod' | 'online'; lat?: number; lng?: number }): Promise<Quote> => {
  const { data } = await api.get('/cart/quote', { params });
  return data.data as Quote;
};

/** Guest basket (stored in the browser) priced by the server, with the delivery quote. */
export const fetchGuestCart = async (body: {
  items: { productId: string; quantity: number }[];
  lat?: number;
  lng?: number;
  slot: SlotKey;
}): Promise<CartView> => {
  const { data } = await api.post('/cart/guest', body);
  return n.cart(data.data);
};
