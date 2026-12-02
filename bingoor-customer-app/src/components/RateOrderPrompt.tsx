import { Ionicons } from '@react-native-vector-icons/ionicons/static';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Modal, Pressable, View } from 'react-native';
import { submitReview } from '../api/catalog';
import { api } from '../api/client';
import type { AppNav } from '../navigation/types';
import { usePublicSettingsQuery } from '../store/catalogApi';
import { colors, ms, radius, space, themed } from '../theme';
import { Button } from '../ui/Button';
import { Txt } from '../ui/Text';
import type { ApiEnvelope } from '../types';

interface ToRate {
  _id: string;
  orderNumber: string;
  items: { productId: string; name: string; image?: string }[];
}

/** Closed without rating: not asked again until the app is opened next time. */
const closedThisRun = new Set<string>();

/**
 * Like the website: once an order is delivered, the customer is asked to rate what they bought - each time the
 * app opens (or comes back to the front) until they do. The stars go onto every product in that order; then,
 * if the admin set a Google review link, they are invited to rate Bingoor there too.
 */
export function RateOrderPrompt() {
  const nav = useNavigation<AppNav>();
  const { data: settings } = usePublicSettingsQuery();
  const [order, setOrder] = useState<ToRate | null>(null);
  const [stars, setStars] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const check = useCallback(() => {
    api
      .get<ApiEnvelope<ToRate | null>>('/orders/to-rate')
      .then(({ data }) => {
        const o = data.data;
        if (o && !closedThisRun.has(o._id)) {
          setStars(0);
          setDone(false);
          setOrder(o);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') check();
    });
    return () => sub.remove();
  }, [check]);

  if (!order) return null;

  const close = () => {
    closedThisRun.add(order._id);
    setOrder(null);
  };
  const send = async () => {
    if (!stars) return;
    setBusy(true);
    await Promise.all(order.items.map((i) => submitReview(i.productId, stars).catch(() => undefined)));
    setBusy(false);
    setDone(true);
    closedThisRun.add(order._id);
  };
  const googleUrl = (settings as { googleReviewUrl?: string } | undefined)?.googleReviewUrl;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close">
        <Pressable style={styles.sheet} onPress={() => undefined} accessibilityRole="none">
          <Pressable onPress={close} hitSlop={12} style={styles.x} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={ms(20)} color={colors.inkMuted} />
          </Pressable>
          {done ? (
            <>
              <Txt variant="h2" center>Thank you!</Txt>
              <Txt variant="body" tone="muted" center style={styles.body}>Your rating helps other customers.</Txt>
              {googleUrl ? (
                <Button label="Also rate us on Google" onPress={() => { setOrder(null); Linking.openURL(googleUrl).catch(() => undefined); }} />
              ) : (
                <Button label="Close" onPress={() => setOrder(null)} />
              )}
            </>
          ) : (
            <>
              <Txt variant="h2" center>How was your order?</Txt>
              <Txt variant="body" tone="muted" center style={styles.body}>
                Order {order.orderNumber} was delivered. Tap a star to rate {order.items.length === 1 ? order.items[0].name : `your ${order.items.length} items`}.
              </Txt>
              <View style={styles.stars}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable key={n} onPress={() => setStars(n)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}>
                    <Ionicons name={n <= stars ? 'star' : 'star-outline'} size={ms(36)} color={n <= stars ? '#F5A623' : colors.inkMuted} />
                  </Pressable>
                ))}
              </View>
              <Button label="Submit rating" block loading={busy} disabled={!stars || busy} onPress={send} />
              <Pressable onPress={() => { close(); nav.navigate('OrderDetail', { id: order._id }); }} style={styles.link}>
                <Txt variant="label" tone="brand" center>View order</Txt>
              </Pressable>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = themed(({ c }) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.xl, paddingBottom: space.xxl * 2 },
  x: { position: 'absolute', right: space.md, top: space.md, zIndex: 1 },
  body: { marginTop: space.xs, marginBottom: space.lg },
  stars: { flexDirection: 'row', justifyContent: 'center', gap: space.md, marginBottom: space.lg },
  link: { marginTop: space.md, paddingVertical: space.xs },
}));
