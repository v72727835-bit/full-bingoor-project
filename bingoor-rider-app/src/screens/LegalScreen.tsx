import { Ionicons } from '@react-native-vector-icons/ionicons/static';
import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DELIVERY_PARTNER_PRIVACY } from '../content/deliveryPartnerPrivacy';
import { DELIVERY_PARTNER_TERMS } from '../content/deliveryPartnerTerms';
import { colors, radius, shadow } from '../theme';

type Segment = { text: string; bold: boolean };

/** Splits "**bold** text" into segments; empty "****" pairs drop out. */
function parse(paragraph: string): Segment[] {
  const out: Segment[] = [];
  paragraph.split('**').forEach((text, i) => {
    if (!text) return;
    const bold = i % 2 === 1;
    const last = out[out.length - 1];
    if (last && last.bold === bold) last.text += text;
    else out.push({ text, bold });
  });
  return out;
}

const DOCS = {
  privacy: { title: 'Privacy Policy', paragraphs: DELIVERY_PARTNER_PRIVACY },
  terms: { title: 'Terms & Conditions', paragraphs: DELIVERY_PARTNER_TERMS },
};

export type LegalDoc = keyof typeof DOCS;

/** Delivery partner Privacy Policy / Terms, reachable from sign in and Profile. */
export function LegalScreen({ doc }: { doc: LegalDoc }) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { title, paragraphs } = DOCS[doc];

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={21} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{title}</Text>
      </View>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 28 }]}>
        <View style={styles.card}>
          {paragraphs.map((p, i) => {
            const segments = parse(p);
            if (i === 0) return <Text key={i} style={styles.docTitle}>{p.replace(/\*\*/g, '')}</Text>;
            const isHeading = segments.length > 0 && segments.every((s) => s.bold || !s.text.trim());
            return (
              <Text key={i} style={isHeading ? styles.heading : styles.para}>
                {isHeading ? segments.map((s) => s.text).join('') : segments.map((s, j) => s.bold ? <Text key={j} style={styles.bold}>{s.text}</Text> : s.text)}
              </Text>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

export function PrivacyScreen() { return <LegalScreen doc="privacy" />; }
export function TermsScreen() { return <LegalScreen doc="terms" />; }

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 10, backgroundColor: colors.background },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginRight: 12, ...shadow },
  headerTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  scroll: { padding: 16 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 18, ...shadow },
  docTitle: { color: colors.text, fontSize: 19, fontWeight: '800', marginBottom: 12 },
  heading: { color: colors.text, fontSize: 15.5, fontWeight: '800', marginTop: 14, marginBottom: 6 },
  para: { color: colors.text, fontSize: 14, lineHeight: 21, marginBottom: 10 },
  bold: { fontWeight: '800' },
});
