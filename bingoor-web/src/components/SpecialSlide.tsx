'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { telLink, whatsappLink } from '../lib/specialOrder';
import { Icon } from './Icon';
import s from './SpecialSlide.module.css';

/** How long the message stays out each time before it slides back, in ms. */
const HOLD_MS = 1000;
/** Once the customer taps ✕ it stays parked for the rest of this visit. */
const DISMISS_KEY = 'bingoor.specialSlide.closed';

const isDismissed = () => {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * "For special order call at …" tab on the right edge of a category or product
 * page. Slides out, goes back after a second leaving only the arrow, and slides
 * out again every `intervalSeconds` (admin). Arrow toggles it; ✕ parks it for good.
 * Shown only when one of `categoryIds` is a category the admin picked.
 */
export function SpecialSlide({ categoryIds }: { categoryIds: (string | null | undefined)[] }) {
  const slide = useSettings()?.specialSlide;
  const wanted = categoryIds.filter(Boolean).join(',');
  const active = !!slide && categoryIds.some((id) => id && slide.categoryIds.includes(id));
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const pinned = useRef(false);
  const closed = useRef(false);

  useEffect(() => {
    if (!active || !slide) return;
    if (closed.current || isDismissed()) {
      closed.current = true;
      setDismissed(true);
      return;
    }
    let hide: ReturnType<typeof setTimeout> | undefined;
    const peek = () => {
      if (pinned.current || closed.current) return;
      setOpen(true);
      clearTimeout(hide);
      // 350 ms to slide in, then it stays a second before going back.
      hide = setTimeout(() => {
        if (!pinned.current) setOpen(false);
      }, 350 + HOLD_MS);
    };
    const first = setTimeout(peek, 600);
    const every = setInterval(() => {
      if (!closed.current && !isDismissed()) peek();
    }, Math.max(5, slide.intervalSeconds) * 1000);
    return () => {
      clearTimeout(first);
      clearTimeout(hide);
      clearInterval(every);
    };
  }, [active, slide, wanted]);

  if (!active || !slide) return null;
  const tel = telLink(slide.callNumber);
  const wa = whatsappLink(slide.whatsappNumber);

  const toggle = () => {
    pinned.current = !open;
    setOpen(!open);
  };
  const close = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* private mode: parked for this page only */
    }
    pinned.current = false;
    closed.current = true;
    setDismissed(true);
    setOpen(false);
  };

  return (
    <div className={s.dock} data-open={open} data-dismissed={dismissed} role="complementary" aria-label="Special order">
      <button type="button" className={s.arrow} onClick={toggle} aria-label={open ? 'Hide special order message' : 'Show special order message'} aria-expanded={open}>
        <Icon name={open ? 'chevron-right' : 'chevron-left'} size={18} />
      </button>
      <div className={s.panel}>
        <div className={s.text}>
          {slide.message}{' '}
          {tel ? (
            <a href={tel} className={s.num}>
              {slide.callNumber}
            </a>
          ) : null}
        </div>
        {wa ? (
          <a href={wa} className={s.wa} target="_blank" rel="noopener noreferrer" aria-label="Send a WhatsApp message for a special order">
            <Icon name="whatsapp" size={18} />
          </a>
        ) : null}
        <button type="button" className={s.close} onClick={close} aria-label="Close">
          <Icon name="x" size={16} />
        </button>
      </div>
    </div>
  );
}
