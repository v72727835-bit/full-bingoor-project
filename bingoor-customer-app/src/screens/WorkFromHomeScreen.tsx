import { Ionicons } from '@react-native-vector-icons/ionicons/static';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Share, Pressable, View } from 'react-native';
import { fetchCoins, type CoinsSummary } from '../api/coins';
import { InlineVideo } from '../components/InlineVideo';
import { colors, gutter, ms, radius, space, themed } from '../theme';
import { AppHeader } from '../ui/AppHeader';
import { Button } from '../ui/Button';
import { Banner } from '../ui/Feedback';
import { Screen } from '../ui/Screen';
import { Txt } from '../ui/Text';
import { useToast } from '../ui/Toast';

/** What the customer is told when they press Withdraw your salary. */
const WITHDRAW_MESSAGE = 'Whenever you complete the target, the bank detail form will appear to you automatically and you can withdraw your salary.';

/** Work from home: a video, how the referral works, the customer's own code to share, and the FAQ. */
export function WorkFromHomeScreen() {
  const toast = useToast();
  const [data, setData] = useState<CoinsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);

  useEffect(() => {
    fetchCoins()
      .then(setData)
      .catch(() => setError('Could not load this page. Check your internet and try again.'));
  }, []);

  const r = data?.rules ?? { signupCoins: 50, referrerCoins: 100, firstOrderCoins: 100, orderCoins: 50, videoUrl: '', moreVideosUrl: '' };

  const share = async () => {
    if (!data) return;
    try {
      await Share.share({ message: `Shop on Bingoor and use my referral code ${data.code} to get ${r.signupCoins} coins. Download the app: https://bingoor.com` });
    } catch {
      toast.show('Could not open sharing');
    }
  };

  const faq = [
    { q: 'When can I withdraw my coins into my bank account?', a: 'You can withdraw your coins into your bank account when you share your referral code with 2K people / family / friends / relatives.' },
    { q: 'How many coins will I get on every shopping?', a: `You will get ${r.orderCoins} coins on every shopping.` },
    { q: 'When can I withdraw the coins I get on every shopping on bingoor.com?', a: 'When you have shopped 4K times on bingoor.com you can withdraw your coins, or you can use them on bingoor.com for shopping.' },
    { q: 'Tell me how many ways to get coins', a: `There are 2 ways to get coins on Bingoor.\n1st way: when you share your referral code with someone you generate ${r.referrerCoins} coins.\n2nd way: each time you shop on Bingoor you get ${r.orderCoins} coins.\nTerms and conditions apply.` },
  ];

  return (
    <Screen background="surface" edges={['top', 'bottom']}>
      <AppHeader title="Work from home" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {error ? <Banner tone="danger" message={error} style={{ marginBottom: space.md }} /> : null}
        <InlineVideo url={r.videoUrl} moreUrl={r.moreVideosUrl} />

        <View style={styles.box}>
          <Txt variant="body">
            Send your referral code to your family members and friends. When they use your referral code they will get {r.signupCoins} coins and you will get {r.referrerCoins} coins, and when they make their 1st shopping you will get {r.firstOrderCoins} coins (only on their 1st shopping).
          </Txt>
          <Txt variant="h3" center style={{ marginTop: space.md }}>
            On Every shopping you will get {r.orderCoins} coins
          </Txt>
          <Txt variant="caption" tone="muted" center style={{ marginTop: space.xs }}>
            Every time you shop, {r.orderCoins} coins are added, and they show in Total coins.
          </Txt>
        </View>

        {showCode && data ? (
          <View style={styles.codeCard}>
            <Txt variant="overline" tone="muted">
              Your referral code
            </Txt>
            <Txt variant="display" style={styles.code} selectable>
              {data.code}
            </Txt>
            <Txt variant="caption" tone="muted" center>
              {data.referred} {data.referred === 1 ? 'friend has' : 'friends have'} used it
            </Txt>
            <Button label="Share my code" icon="share-social-outline" onPress={share} style={{ marginTop: space.md }} />
          </View>
        ) : (
          <Button label="Generate referral code" icon="gift-outline" loading={!data && !error} disabled={!data} onPress={() => setShowCode(true)} style={{ marginTop: space.lg }} />
        )}

        {/* Who used this customer's code and what referrals have earned them. */}
        {data ? (
          <View style={styles.box}>
            <Txt variant="h3">Your referrals</Txt>
            <Txt variant="bodySm" tone="muted" style={{ marginTop: space.xs }}>
              {data.referred} {data.referred === 1 ? 'person has' : 'people have'} used your code · {(data.referralCoins ?? 0).toLocaleString('en-IN')} coins earned from referrals
            </Txt>
            {(data.friends ?? []).slice(0, 30).map((f, i) => (
              <View key={`${f.name}-${i}`} style={styles.friendRow}>
                <Ionicons name="person-circle-outline" size={ms(20)} color={colors.brand} />
                <Txt variant="bodySm" style={{ flex: 1 }} numberOfLines={1}>
                  {f.name}
                </Txt>
                <Txt variant="caption" tone={f.shopped ? 'brand' : 'muted'}>
                  {f.shopped ? 'Shopped' : 'Joined'}
                </Txt>
              </View>
            ))}
          </View>
        ) : null}

        <Txt variant="h3" style={styles.faqTitle}>
          FAQ
        </Txt>
        {faq.map((f, i) => (
          <FaqItem key={i} q={f.q} a={f.a} />
        ))}

        {/* Last on the page: the salary withdrawal (opens once the target is reached). */}
        <Button
          label="Withdraw your salary"
          icon="wallet-outline"
          variant="secondary"
          style={{ marginTop: space.xl }}
          onPress={() => Alert.alert('Withdraw your salary', WITHDRAW_MESSAGE)}
        />
      </ScrollView>
    </Screen>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.faq}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} style={styles.faqHead}>
        <Txt variant="label" style={{ flex: 1 }}>
          {q}
        </Txt>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={ms(18)} color={colors.inkMuted} />
      </Pressable>
      {open ? (
        <Txt variant="bodySm" tone="muted" style={styles.faqBody}>
          {a}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = themed(({ c }) => ({
  // Generous bottom room so the last buttons / FAQ never sit under the phone's navigation bar.
  content: { paddingHorizontal: gutter, paddingBottom: space.xxl * 3, paddingTop: space.md, flexGrow: 1 },
  box: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSunken, borderWidth: 1, borderColor: c.border },
  codeCard: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: 1.5, borderColor: '#E9A71C', alignItems: 'center', backgroundColor: c.surfaceSunken },
  code: { letterSpacing: 4, color: '#B77900', marginVertical: space.xs },
  faqTitle: { marginTop: space.xl, marginBottom: space.sm },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: ms(6) },
  faq: { borderBottomWidth: 1, borderBottomColor: c.border },
  faqHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: ms(14) },
  faqBody: { paddingBottom: ms(14) },
}));
