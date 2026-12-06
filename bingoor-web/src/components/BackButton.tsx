'use client';

import { useRouter } from 'next/navigation';
import React from 'react';
import { Icon } from './Icon';
import s from './BackButton.module.css';

/**
 * Back one step. Phones hide the browser chrome so the page has its own back
 * button. With no history (opened from a link) go to the fallback route.
 */
export function BackButton({ fallback = '/', label = 'Back' }: { fallback?: string; label?: string }) {
  const router = useRouter();

  const goBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push(fallback);
  };

  return (
    <button className={s.btn} onClick={goBack} aria-label={label}>
      <Icon name="chevron-left" size={18} />
      {label}
    </button>
  );
}
