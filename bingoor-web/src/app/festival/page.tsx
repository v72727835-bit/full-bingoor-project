'use client';

import Image from 'next/image';
import React, { useEffect, useState } from 'react';
import { fetchFestival } from '../../api/catalog';
import { ProductCard, ProductCardSkeleton } from '../../components/ProductCard';
import { Rail } from '../../components/Rail';
import { Alert, Button, SectionHead, SeeAll } from '../../components/ui';
import { getErrorMessage } from '../../lib/client';
import { POINT_EVENT } from '../../lib/deliveryPoint';
import { FestivalPage } from '../../lib/types';
import s from './festival.module.css';

/**
 * Festival tab (Rakhi, Diwali...): cover banner, then one row per admin-picked
 * aisle with a "See all". Laid out like the home feed.
 */
export default function FestivalTab() {
  const [page, setPage] = useState<FestivalPage | null>(null);
  const [error, setError] = useState('');

  const load = () => {
    fetchFestival()
      .then((p) => {
        setPage(p);
        setError('');
      })
      .catch((e) => setError(getErrorMessage(e)));
  };
  useEffect(() => {
    load();
    // rows depend on location (far customers only see admin picks)
    window.addEventListener(POINT_EVENT, load);
    return () => window.removeEventListener(POINT_EVENT, load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error && !page) {
    return (
      <div className="page" style={{ paddingTop: 28, maxWidth: 560 }}>
        <Alert tone="bad">{error}</Alert>
        <Button onClick={load} icon="repeat">
          Try again
        </Button>
      </div>
    );
  }

  if (!page) {
    return (
      <div className="page" style={{ paddingTop: 20 }}>
        <div className={s.bannerSkeleton} />
        <div className="grid-products">
          {Array.from({ length: 6 }).map((_, i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (!page.enabled || page.sections.length === 0) {
    return (
      <div className="page" style={{ paddingTop: 28, maxWidth: 560 }}>
        <h1 className="h1">{page.name}</h1>
        <p className="body-sm" style={{ marginTop: 8 }}>
          Nothing here just yet. Come back soon for the {page.name.toLowerCase()} picks.
        </p>
      </div>
    );
  }

  return (
    <div className="page rise" style={{ paddingTop: 16 }}>
      {page.banner ? (
        <div className={s.banner}>
          <Image src={page.banner} alt={page.name} width={1040} height={360} className="photo-fill" unoptimized priority />
        </div>
      ) : (
        <h1 className={`h1 ${s.title}`}>{page.name}</h1>
      )}

      {page.sections.map((section) => (
        <section key={section.category.id} className={s.section}>
          <SectionHead title={section.title || section.category.name} />
          {/* Points 14 / 27: the short card, 3 across on a phone, the row slides for the rest. */}
          <Rail className={s.peekRail}>
            {section.items.map((p) => (
              <ProductCard key={p.id} product={p} compact tint={section.category.tint} />
            ))}
          </Rail>
          {/* opens the aisle with all its child categories */}
          <div className={s.seeAll}>
            <SeeAll
              href={`/categories/${section.category.slug}`}
              previews={section.items.map((p) => p.photo)}
              label={`See all ${section.category.name}`}
            />
          </div>
        </section>
      ))}
    </div>
  );
}
