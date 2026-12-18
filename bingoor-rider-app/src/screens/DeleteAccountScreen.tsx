import { Ionicons } from '@react-native-vector-icons/ionicons/static';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteMyAccount } from '../api/rider';
import { getErrorMessage } from '../api/client';
import { ErrorBanner } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { PageHeader } from '../components/PageHeader';
import { TextField } from '../components/TextField';
import { useAuth } from '../context/AuthContext';
import { colors, radius, shadow } from '../theme';

const POINTS = [
  'Your name, phone number, email and bank / UPI details are removed.',
  'You are signed out and cannot sign in with this number again.',
  'Past deliveries and your passbook stay in our records for accounts and tax.',
];

/**
 * Self-delete for delivery partners. The server refuses while a parcel is on
 * the way, COD cash is unsubmitted or the wallet still has money, and says why.
 */
export default function DeleteAccountScreen() {
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await deleteMyAccount(password);
      Alert.alert('Account deleted', 'Your delivery partner account has been deleted.');
      await signOut();
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    if (!password) return setError('Enter your password to confirm.');
    Alert.alert('Delete your account?', 'This cannot be undone.', [
      { text: 'Keep account', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void run() },
    ]);
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <PageHeader title="Delete account" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 28 }} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <View style={styles.iconWrap}><Ionicons name="trash-outline" size={24} color="#B91C1C" /></View>
          <Text style={styles.title}>Delete your delivery partner account</Text>
          {POINTS.map((p) => (
            <View key={p} style={styles.point}><Text style={styles.dot}>•</Text><Text style={styles.pointText}>{p}</Text></View>
          ))}
          <Text style={styles.before}>
            Before deleting: finish or cancel any order you are carrying, submit your COD cash, and withdraw your wallet balance.
          </Text>
        </View>

        <View style={[styles.card, { marginTop: 14 }]}>
          <ErrorBanner message={error} />
          <TextField label="Password" icon="lock-closed-outline" secure value={password} onChangeText={setPassword} placeholder="Your current password" autoCapitalize="none" />
          <Button title="Delete my account" onPress={confirm} loading={busy} disabled={busy} style={{ marginTop: 6, backgroundColor: '#B91C1C' }} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, ...shadow },
  iconWrap: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#FEE2E2', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  title: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 10 },
  point: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  dot: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  pointText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 20 },
  before: { color: colors.primaryDark, fontSize: 13, lineHeight: 19, fontWeight: '600', marginTop: 8 },
});
