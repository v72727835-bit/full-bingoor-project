import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { getErrorMessage } from '../api/client';
import { fetchCoins, applyReferralCode, markCoinsSeen } from '../api/coins';
import { gutter, ms, radius, space, themed } from '../theme';
import { Button } from '../ui/Button';
import { Txt } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { CoinRain } from './CoinRain';

/**
 * Account: a small "Referral Code" box with a Save button. Saving a friend's code pays the welcome coins and
 * gold coins rain over the whole account screen with "Congratulation you generated 50 coins".
 */
/**
 * Also the coin rain for everything earned while the customer was elsewhere (a friend used their code, they
 * shopped...): each time Account opens (`active`), new coins rain down once, then are marked seen.
 */
export function ReferralBox({ active = true }: { active?: boolean }) {
  const [code, setCode] = useState('');
  const [used, setUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [won, setWon] = useState<number | null>(null);
  const [rainText, setRainText] = useState<string | undefined>();

  useEffect(() => {
    if (!active) return;
    let live = true;
    fetchCoins()
      .then((d) => {
        if (!live) return;
        setUsed(d.usedCode);
        if ((d.unseen ?? 0) > 0) {
          setRainText(`Congratulation you got ${d.unseen} coins`);
          setWon(d.unseen ?? 0);
          markCoinsSeen().catch(() => undefined);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [active]);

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
      setRainText(undefined);
      setWon(r.coins);
      markCoinsSeen().catch(() => undefined);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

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
      <CoinRain visible={won !== null} coins={won ?? 0} message={rainText} onClose={() => setWon(null)} />
    </>
  );
}

const styles = themed(({ c }) => ({
  box: { marginHorizontal: gutter, marginTop: space.md, padding: ms(14), borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
}));
