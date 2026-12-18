import { Ionicons } from '@react-native-vector-icons/ionicons/static';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { colors, radius, shadow } from '../theme';

const EMAIL = 'info@bingoor.com';

/** Same details as bingoor.com/contact, plus a call button for the support line. */
export default function ContactScreen() {
  const insets = useSafeAreaInsets();
  const [phone, setPhone] = useState<string | null>(null);
  useEffect(() => {
    api.get('/settings/public')
      .then((r) => setPhone(String(r.data?.data?.supportPhone ?? '').trim() || null))
      .catch(() => setPhone(null));
  }, []);

  return (
    <View style={styles.root}>
      <PageHeader title="Contact us" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 28 }}>
        <Text style={styles.lead}>We are here to help with orders, deliveries, payouts and anything else.</Text>

        <View style={[styles.note, styles.noteBad]}>
          <Ionicons name="warning-outline" size={18} color="#B91C1C" />
          <Text style={[styles.noteText, { color: '#991B1B' }]}>
            Be cautious: a Bingoor representative will never ask for your bank account number, UPI PIN, CVV, OTP or card details.
          </Text>
        </View>
        <View style={styles.note}>
          <Ionicons name="call-outline" size={18} color={colors.primaryDark} />
          <Text style={styles.noteText}>Watch out for fake numbers. Use only the contact details on this page.</Text>
        </View>

        <View style={styles.card}>
          {phone ? (
            <Row icon="call-outline" title="Call support" value={phone} onPress={() => void Linking.openURL(`tel:${phone}`)} border />
          ) : null}
          <Row icon="mail-outline" title="Write to us" value={EMAIL} onPress={() => void Linking.openURL(`mailto:${EMAIL}?subject=${encodeURIComponent('Delivery partner help')}`)} />
        </View>

        <Text style={styles.section}>Registered office</Text>
        <View style={styles.card}>
          <Text style={styles.address}>AUAXI AID{'\n'}First floor, 35 A, Shyam Nagar 3rd,{'\n'}Mangalam Ananda Road,{'\n'}Jaipur, Rajasthan – 302029</Text>
          <Text style={styles.gst}>GSTIN 08BPNPC9732A1ZZ</Text>
        </View>
      </ScrollView>
    </View>
  );
}

function Row({ icon, title, value, onPress, border }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; value: string; onPress: () => void; border?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.row, border && styles.rowBorder]} accessibilityRole="button">
      <View style={styles.rowIcon}><Ionicons name={icon} size={19} color={colors.primary} /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowValue}>{value}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  lead: { color: colors.muted, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: 12, marginBottom: 10 },
  noteBad: { backgroundColor: '#FEE2E2' },
  noteText: { flex: 1, color: colors.primaryDark, fontSize: 13, lineHeight: 19, fontWeight: '600' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 6, marginTop: 6, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: colors.text, fontWeight: '800', fontSize: 14.5 },
  rowValue: { color: colors.muted, fontSize: 13, marginTop: 2 },
  section: { color: colors.text, fontWeight: '800', fontSize: 16, marginTop: 22, marginBottom: 4 },
  address: { color: colors.text, fontSize: 14, lineHeight: 21, paddingTop: 8 },
  gst: { color: colors.muted, fontSize: 13, marginTop: 8, paddingBottom: 8 },
});
