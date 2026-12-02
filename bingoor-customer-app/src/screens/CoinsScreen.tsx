import { Ionicons } from '@react-native-vector-icons/ionicons/static';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { fetchCoins, type CoinsSummary } from '../api/coins';
import { CoinIcon } from '../components/CoinIcon';
import { InlineVideo } from '../components/InlineVideo';
import type { AppNav } from '../navigation/types';
import { colors, gutter, ms, radius, space, themed } from '../theme';
import { AppHeader } from '../ui/AppHeader';
import { Button } from '../ui/Button';
import { Banner } from '../ui/Feedback';
import { Screen } from '../ui/Screen';
import { Txt } from '../ui/Text';

/** Total coins: a video, what shopping earns, the balance, and the two buttons that lead to Work from home. */
export function CoinsScreen() {
  const navigation = useNavigation<AppNav>();
  const [data, setData] = useState<CoinsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      fetchCoins()
        .then((d) => alive && (setData(d), setError(null)))
        .catch(() => alive && setError('Could not load your coins. Check your internet and try again.'));
      return () => {
        alive = false;
      };
    }, []),
  );

  const goWork = () => navigation.navigate('WorkFromHome');

  return (
    <Screen background="surface" edges={['top', 'bottom']}>
      <AppHeader title="Total coins" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {error ? <Banner tone="danger" message={error} style={{ marginBottom: space.md }} /> : null}
        <InlineVideo url={data?.rules.videoUrl} moreUrl={data?.rules.moreVideosUrl} />

        <Txt variant="h2" center style={styles.promise}>
          On Every shopping you will get {data?.rules.orderCoins ?? 50} coins
        </Txt>

        <View style={styles.balanceCard}>
          {data ? (
            <View style={styles.balanceRow}>
              <CoinIcon size={44} />
              <Txt variant="display" style={styles.balance}>
                {data.balance.toLocaleString('en-IN')}
              </Txt>
            </View>
          ) : (
            <ActivityIndicator color={colors.brand} />
          )}
          <Txt variant="bodySm" tone="muted" center style={{ marginTop: space.sm }}>
            Withdraw your total coins into your bank account or use all coins to shopping on bingoor.com
          </Txt>
        </View>

        {data?.history.length ? (
          <View style={styles.history}>
            <Txt variant="overline" tone="muted" style={{ marginBottom: space.xs }}>
              Recent coins
            </Txt>
            {data.history.slice(0, 8).map((h, i) => (
              <View key={`${h.createdAt}-${i}`} style={styles.hRow}>
                <Ionicons name="add-circle" size={ms(18)} color={colors.success} />
                <Txt variant="bodySm" style={{ flex: 1 }} numberOfLines={1}>
                  {h.note || 'Coins added'}
                </Txt>
                <Txt variant="label">+{h.amount}</Txt>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.buttons}>
          <Button label="Apply work from home" icon="briefcase-outline" onPress={goWork} />
          <Button label="Generate your Referral code" icon="gift-outline" variant="secondary" onPress={goWork} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = themed(({ c }) => ({
  // Generous bottom room so the last buttons / FAQ never sit under the phone's navigation bar.
  content: { paddingHorizontal: gutter, paddingBottom: space.xxl * 3, paddingTop: space.md, flexGrow: 1 },
  promise: { marginTop: space.lg },
  balanceCard: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSunken, borderWidth: 1, borderColor: c.border, alignItems: 'center' },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  balance: { color: '#B77900' },
  history: { marginTop: space.lg },
  hRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: ms(6) },
  buttons: { marginTop: space.xl, gap: space.sm },
}));
