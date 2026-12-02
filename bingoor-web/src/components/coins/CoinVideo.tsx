'use client';

import React from 'react';
import { videoSource } from '../../lib/video';
import { Icon } from '../Icon';
import s from './coins.module.css';

/** The admin's video at the top of Total coins / Work from home (YouTube / Vimeo link or an uploaded file), and the "More videos" link. */
export function CoinVideo({ url, moreUrl }: { url?: string; moreUrl?: string }) {
  const file = url && /\/uploads\//.test(url) ? { kind: 'file' as const, src: url } : null;
  const v = file ?? videoSource(url);
  return (
    <div>
      <div className={s.video}>
        {v ? (
          v.kind === 'file' ? (
            <video src={v.src} controls playsInline preload="metadata" />
          ) : (
            <iframe src={v.src.replace('autoplay=1', 'autoplay=0')} title="Bingoor coins video" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          )
        ) : (
          <span className="body-sm">Video coming soon</span>
        )}
      </div>
      {moreUrl ? (
        <a className={s.more} href={moreUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="play" size={16} /> More videos
        </a>
      ) : null}
    </div>
  );
}
