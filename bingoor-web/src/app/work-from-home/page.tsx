'use client';

import React, { useEffect, useState } from 'react';
import { CoinsSummary, fetchCoins } from '../../api/coins';
import { CoinVideo } from '../../components/coins/CoinVideo';
import s from '../../components/coins/coins.module.css';
import { Crumbs } from '../../components/Crumbs';
import { RequireAuth } from '../../components/RequireAuth';
import { Alert, Button } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../lib/client';

const WITHDRAW_MESSAGE = 'Whenever you complete the target, the bank detail form will appear to you automatically and you can withdraw your salary.';

/** Work from home: video, how referrals work, the customer's own code to share, their referrals, FAQ and the salary button. */
function WorkInner() {
  const { show } = useToast();
  const [data, setData] = useState<CoinsSummary | null>(null);
  const [error, setError] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [salary, setSalary] = useState(false);
  useEffect(() => {
    fetchCoins().then(setData).catch((e) => setError(getErrorMessage(e)));
    if (new URLSearchParams(window.location.search).get('code') === '1') setShowCode(true);
  }, []);
  const r = data?.rules ?? { signupCoins: 50, referrerCoins: 100, firstOrderCoins: 100, orderCoins: 50, videoUrl: '', moreVideosUrl: '' };
  const share = async () => {
    if (!data) return;
    const text = `Shop on Bingoor and use my referral code ${data.code} to get ${r.signupCoins} coins. https://bingoor.com`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        show('Copied - paste it to your friends', 'success');
      }
    } catch {
      /* closed the share sheet */
    }
  };
  const faq = [
    { q: 'When can I withdraw my coins into my bank account?', a: 'You can withdraw your coins into your bank account when you share your referral code with 2K people / family / friends / relatives.' },
    { q: 'How many coins will I get on every shopping?', a: `You will get ${r.orderCoins} coins on every shopping.` },
    { q: 'When can I withdraw the coins I get on every shopping on bingoor.com?', a: 'When you have shopped 4K times on bingoor.com you can withdraw your coins, or you can use them on bingoor.com for shopping.' },
    { q: 'Tell me how many ways to get coins', a: `There are 2 ways to get coins on Bingoor.\n1st way: when you share your referral code with someone you generate ${r.referrerCoins} coins.\n2nd way: each time you shop on Bingoor you get ${r.orderCoins} coins.\nTerms and conditions apply.` },
  ];
  return (
    <div className={`page rise ${s.wrap}`}>
      <Crumbs trail={[{ label: 'Account', href: '/profile' }, { label: 'Work from home' }]} />
      <h1 className="h1" style={{ marginBottom: 14 }}>Work from home</h1>
      {error ? <Alert tone="bad">{error}</Alert> : null}
      <CoinVideo url={r.videoUrl} moreUrl={r.moreVideosUrl} />
      <div className={s.box}>
        <p>
          Send your referral code to your family members and friends. When they use your referral code they will get {r.signupCoins} coins and you will get {r.referrerCoins} coins, and when they make their 1st shopping you will get {r.firstOrderCoins} coins (only on their 1st shopping).
        </p>
        <h3 className="h3" style={{ textAlign: 'center', marginTop: 12 }}>On Every shopping you will get {r.orderCoins} coins</h3>
      </div>
      {showCode && data ? (
        <div className={s.box} style={{ textAlign: 'center', borderColor: '#E9A71C' }}>
          <small className="eyebrow">Your referral code</small>
          <div className={s.code}>{data.code}</div>
          <Button onClick={share}>Share my code</Button>
        </div>
      ) : (
        <div style={{ marginTop: 16 }}>
          <Button full disabled={!data} onClick={() => setShowCode(true)}>Generate referral code</Button>
        </div>
      )}
      {data ? (
        <div className={s.box}>
          <b>Your referrals</b>
          <p className="body-sm">
            {data.referred} {data.referred === 1 ? 'person has' : 'people have'} used your code · {(data.referralCoins ?? 0).toLocaleString('en-IN')} coins earned from referrals · {data.balance.toLocaleString('en-IN')} coins in total
          </p>
          {(data.friends ?? []).slice(0, 50).map((f, i) => (
            <div key={`${f.name}-${i}`} className={s.row}>
              <span className={s.grow}>{f.name}</span>
              <span className="body-sm">{f.shopped ? 'Shopped' : 'Joined'}</span>
            </div>
          ))}
        </div>
      ) : null}
      <h2 className="h3" style={{ margin: '22px 0 6px' }}>FAQ</h2>
      {faq.map((f) => (
        <details key={f.q} className={s.faq}>
          <summary>{f.q}</summary>
          <p>{f.a}</p>
        </details>
      ))}
      <div style={{ margin: '24px 0 40px' }}>
        <Button full variant="outline" onClick={() => setSalary(true)}>Withdraw your salary</Button>
        {salary ? <Alert tone="brand">{WITHDRAW_MESSAGE}</Alert> : null}
      </div>
    </div>
  );
}

export default function WorkFromHomePage() {
  return (
    <RequireAuth>
      <WorkInner />
    </RequireAuth>
  );
}
