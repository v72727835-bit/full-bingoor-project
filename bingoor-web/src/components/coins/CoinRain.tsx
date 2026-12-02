'use client';

import React, { useEffect, useMemo } from 'react';
import s from './coins.module.css';

/** Gold coins pour down over the whole page with a message in the middle. Tap anywhere, or wait, to close. */
export function CoinRain({ coins, message, onClose }: { coins: number; message?: string; onClose: () => void }) {
  const pieces = useMemo(
    () => Array.from({ length: 36 }, () => ({ left: Math.random() * 100, size: 20 + Math.random() * 22, delay: Math.random() * 1.2, dur: 1.8 + Math.random() * 1.6 })),
    [],
  );
  useEffect(() => {
    const t = setTimeout(onClose, 4300);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className={s.rain} role="dialog" aria-label="Coins" onClick={onClose}>
      {pieces.map((p, i) => (
        <span key={i} className={s.drop} style={{ left: `${p.left}%`, width: p.size, height: p.size, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }}>
          <Coin />
        </span>
      ))}
      <div className={s.rainCard}>
        <span style={{ width: 52, height: 52, display: 'inline-block' }}>
          <Coin />
        </span>
        <b>{message ?? `Congratulation you generated ${coins} coins`}</b>
      </div>
    </div>
  );
}

/** A gold coin, drawn in SVG so it needs no image. */
export function Coin() {
  return (
    <svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="#FFC83D" stroke="#D98E04" strokeWidth="3" />
      <circle cx="20" cy="20" r="12" fill="none" stroke="#E9A71C" strokeWidth="1.5" />
      <text x="20" y="25.5" textAnchor="middle" fontSize="15" fontWeight="900" fill="#A56A00">★</text>
    </svg>
  );
}
