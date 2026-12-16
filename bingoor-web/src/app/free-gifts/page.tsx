'use client';

import React, { useEffect, useState } from 'react';
import { fetchGiftOffers } from '../../api/catalog';
import { Crumbs } from '../../components/Crumbs';
import { Icon } from '../../components/Icon';
import { MediaViewer } from '../../components/MediaViewer';
import { Alert, Button, EmptyState } from '../../components/ui';
import { getErrorMessage } from '../../lib/client';
import { GiftOffer, MediaItem } from '../../lib/types';
import s from './gifts.module.css';

/** Photos of one gift: a big clear picture (like a product page), thumbnails under it, tap to see full screen. */
function GiftPhotos({ images, label }: { images: string[]; label: string }) {
  const [shot, setShot] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const items: MediaItem[] = images.map((url, i) => ({ id: `${label}-${i}`, kind: 'photo', title: `${label} · photo ${i + 1}`, url }));
  return (
    <div className={s.gallery}>
      <button className={s.stage} onClick={() => setZoom(shot)} aria-label="See this photo full screen">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[shot]} alt={`${label} photo ${shot + 1}`} className={s.shot} />
        <span className={s.zoomHint}>
          <Icon name="zoom-in" size={16} />
        </span>
      </button>
      {images.length > 1 ? (
        <div className={s.thumbs}>
          {images.map((src, i) => (
            <button key={`${src}-${i}`} className={s.thumb} data-on={i === shot} onClick={() => setShot(i)} aria-label={`View photo ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" />
            </button>
          ))}
        </div>
      ) : null}
      {zoom !== null ? <MediaViewer items={items} index={zoom} onChange={setZoom} onClose={() => setZoom(null)} /> : null}
    </div>
  );
}

/** Free Gifts & Offers: numbered boxes (Offer 1, 2, 3…) with the admin's photos and text. */
export default function FreeGiftsPage() {
  const [offers, setOffers] = useState<GiftOffer[] | null>(null);
  const [error, setError] = useState('');
  const load = () => {
    setError('');
    fetchGiftOffers()
      .then(setOffers)
      .catch((e) => setError(getErrorMessage(e)));
  };
  useEffect(load, []);

  return (
    <div className={`page rise ${s.wrap}`}>
      <Crumbs trail={[{ label: 'Account', href: '/profile' }, { label: 'Free Gifts & Offers' }]} />
      <h1 className="h1" style={{ marginBottom: 14 }}>Free Gifts &amp; Offers</h1>
      {error ? (
        <>
          <Alert tone="bad">{error}</Alert>
          <Button variant="outline" icon="repeat" onClick={load}>Try again</Button>
        </>
      ) : null}
      {offers && offers.length === 0 ? <EmptyState icon="tag" title="No offers right now" body="Check back soon for free gifts and offers." /> : null}
      {offers?.map((o, i) => (
        <section key={i} className={s.offer}>
          <div className={s.badge}>Offer {i + 1}</div>
          {o.images.length ? <GiftPhotos images={o.images} label={`Offer ${i + 1}`} /> : null}
          {o.text ? <p className={s.text}>{o.text}</p> : null}
        </section>
      ))}
    </div>
  );
}
