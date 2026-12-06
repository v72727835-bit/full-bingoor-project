'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { applyReferralCode, fetchCoins, markCoinsSeen } from '../../api/coins';
import { getErrorMessage } from '../../lib/client';
import { Button } from '../ui';
import { CoinRain } from './CoinRain';
import s from './coins.module.css';

/**
 * Referral code box and coin rain on the account page. Coins earned since the
 * last visit rain once and are then marked seen.
 */
export function ReferralBox() {
  const [code, setCode] = useState('');
  const [used, setUsed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rain, setRain] = useState<{ coins: number; message?: string } | null>(null);
  useEffect(() => {
    fetchCoins()
      .then((d) => {
        setUsed(d.usedCode);
        if ((d.unseen ?? 0) > 0) {
          setRain({ coins: d.unseen ?? 0, message: `Congratulation you got ${d.unseen} coins` });
          markCoinsSeen().catch(() => undefined);
        }
      })
      .catch(() => undefined);
  }, []);
  const save = async () => {
    const clean = code.trim().toUpperCase();
    if (clean.length < 4) return setError('Enter the referral code');
    setBusy(true);
    setError('');
    try {
      const r = await applyReferralCode(clean);
      setUsed(true);
      setCode('');
      setRain({ coins: r.coins });
      markCoinsSeen().catch(() => undefined);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const close = useCallback(() => setRain(null), []);
  return (
    <>
      {!used ? (
        <div className={s.box} style={{ marginBottom: 18 }}>
          <b>Referral Code</b>
          <div className={s.refBox}>
            <input value={code} maxLength={20} placeholder="Enter a friend's code" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ''))} />
            <Button loading={busy} onClick={save}>Save</Button>
          </div>
          {error ? <p className="body-sm" style={{ color: 'var(--bad, #c0392b)', marginTop: 6 }}>{error}</p> : null}
        </div>
      ) : null}
      {rain ? <CoinRain coins={rain.coins} message={rain.message} onClose={close} /> : null}
    </>
  );
}
