'use client';

import React from 'react';
import { useSettings } from '../context/SettingsContext';
import { telLink, whatsappLink } from '../lib/specialOrder';
import { Icon } from './Icon';
import s from './SpecialOrderLines.module.css';

/**
 * "For Special order call at …" and "For Special order send WhatsApp message"
 * lines. Shown only while the admin has them switched on.
 * `show` picks which lines this spot carries.
 */
export function SpecialOrderLines({
  show = 'both',
  size = 'md',
  className,
}: {
  show?: 'both' | 'call' | 'whatsapp';
  size?: 'md' | 'lg';
  className?: string;
}) {
  const so = useSettings()?.specialOrder;
  if (!so) return null;
  const tel = show !== 'whatsapp' ? telLink(so.callNumber) : null;
  const wa = show !== 'call' ? whatsappLink(so.whatsappNumber) : null;
  if (!tel && !wa) return null;
  return (
    <div className={`${s.wrap} ${size === 'lg' ? s.lg : ''} ${className ?? ''}`}>
      {tel ? (
        <a href={tel} className={s.line}>
          <Icon name="phone" size={size === 'lg' ? 18 : 16} />
          <span>
            <span className={s.red}>For Special order call at-</span> <b>{so.callNumber}</b>
          </span>
        </a>
      ) : null}
      {wa ? (
        <a href={wa} className={s.line} target="_blank" rel="noopener noreferrer">
          <span className={s.wa}>
            <Icon name="whatsapp" size={size === 'lg' ? 20 : 18} />
          </span>
          <span>For Special order send WhatsApp message</span>
        </a>
      ) : null}
    </div>
  );
}
