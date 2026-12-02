'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { CoinsSummary, fetchCoins } from '../../api/coins';
import { Coin } from '../../components/coins/CoinRain';
import { CoinVideo } from '../../components/coins/CoinVideo';
import s from '../../components/coins/coins.module.css';
import { Crumbs } from '../../components/Crumbs';
import { RequireAuth } from '../../components/RequireAuth';
import { Alert } from '../../components/ui';
import { getErrorMessage } from '../../lib/client';

/** Total coins: the video, what shopping earns, the balance, recent coins, and the two buttons to Work from home. */
function CoinsInner() {
  const [data, setData] = useState<CoinsSummary | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetchCoins().then(setData).catch((e) => setError(getErrorMessage(e)));
  }, []);
  return (
    <div className={`page rise ${s.wrap}`}>
      <Crumbs trail={[{ label: 'Account', href: '/profile' }, { label: 'Total coins' }]} />
      <h1 className="h1" style={{ marginBottom: 14 }}>Total coins</h1>
      {error ? <Alert tone="bad">{error}</Alert> : null}
      <CoinVideo url={data?.rules.videoUrl} moreUrl={data?.rules.moreVideosUrl} />
      <h2 className={`h2 ${s.promise}`}>On Every shopping you will get {data?.rules.orderCoins ?? 50} coins</h2>
      <div className={s.box} style={{ textAlign: 'center' }}>
        <div className={s.balance}>
          <span style={{ width: 44, height: 44, display: 'inline-block' }}><Coin /></span>
          {data ? data.balance.toLocaleString('en-IN') : '…'}
        </div>
        <p className="body-sm">Withdraw your total coins into your bank account or use all coins to shopping on bingoor.com</p>
      </div>
      {data?.history.length ? (
        <div className={s.box}>
          <b>Recent coins</b>
          {data.history.slice(0, 10).map((h, i) => (
            <div key={`${h.createdAt}-${i}`} className={s.row}>
              <span className={s.grow}>{h.note || 'Coins added'}</span>
              <b>+{h.amount}</b>
            </div>
          ))}
        </div>
      ) : null}
      <div className={s.buttons}>
        <Link href="/work-from-home" className="btn btn-lg btn-primary btn-full">Apply work from home</Link>
        <Link href="/work-from-home?code=1" className="btn btn-lg btn-outline btn-full">Generate your Referral code</Link>
      </div>
    </div>
  );
}

export default function CoinsPage() {
  return (
    <RequireAuth>
      <CoinsInner />
    </RequireAuth>
  );
}
