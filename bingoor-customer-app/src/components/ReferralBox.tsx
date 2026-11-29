import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { getErrorMessage } from '../api/client';
import { fetchCoins, applyReferralCode } from '../api/coins';
import { gutter, ms, radius, space, themed } from '../theme';
import { Button } from '../ui/Button';
import { Txt } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { CoinRain } from './CoinRain';

/**
 * Account: a small "Referral Code" box with a Save button. Saving a friend's code pays the welcome coins and
 * gold coins rain over the whole account screen with "Congratulation you generated 50 coins".
 */
export function ReferralBox() {
  const [code, setCode] = useState('');
  const [used, setUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [won, setWon] = useState<number | null>(null);

  useEffect(() => {
    fetchCoins()
      .then((d) => setUsed(d.usedCode))
      .catch(() => undefined);
  }, []);

  const save = async () => {
    const clean = code.trim();
    if (clean.length < 4) {
      setError('Enter the referral code');
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const r = await applyReferralCode(clean);
      setUsed(true);
      setCode('');
      setWon(r.coins);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (used && won === null) return null; // a code can be used only once; nothing left to enter

  return (
    <>
      {!used ? (
        <View style={styles.box}>
          <Txt variant="label" style={{ marginBottom: space.xs }}>
            Referral Code
          </Txt>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <TextField
                placeholder="Enter a friend's code"
                autoCapitalize="characters"
                maxLength={20}
                value={code}
                error={error}
                onChangeText={(t) => {
                  setCode(t.toUpperCase().replace(/[^0-9A-Z]/g, ''));
                  if (error) setError(undefined);
                }}
                onSubmitEditing={save}
                returnKeyType="done"
              />
            </View>
            <Button label="Save" size="sm" loading={busy} disabled={busy} onPress={save} />
          </View>
        </View>
      ) : null}
      <CoinRain visible={won !== null} coins={won ?? 0} onClose={() => setWon(null)} />
    </>
  );
}

const styles = themed(({ c }) => ({
  box: { marginHorizontal: gutter, marginTop: space.md, padding: ms(14), borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
}));
