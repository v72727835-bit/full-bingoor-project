'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { updateMe } from '../../api/account';
import { useCart } from '../../context/CartContext';
import { useCatalog } from '../../context/CatalogContext';
import { useLanguage } from '../../context/LanguageContext';
import { useSettings } from '../../context/SettingsContext';
import { useSlot } from '../../context/SlotContext';
import { useToast } from '../../context/ToastContext';
import { getTip, setTip } from '../../lib/tip';
import { PICK_SECONDS, autoAddedId, autoRemovedMessage, forgetAutoAdded, rememberAutoAdded } from '../../lib/pointsAuto';
import { useQuote } from '../../lib/useQuote';
import { DeliverySlots } from '../../components/DeliverySlots';
import { fitClass } from '../../lib/art';
import { getErrorMessage } from '../../lib/client';
import { quoteDeliveryText, shortDelivery } from '../../lib/deliveryText';
import { Icon } from '../../components/Icon';
import { QuantityStepper } from '../../components/QuantityStepper';
import { TopUpSheet } from '../../components/TopUpSheet';
import { ProductCard, ProductCardSkeleton } from '../../components/ProductCard';
import { fetchPointsProducts } from '../../api/catalog';
import { Product } from '../../lib/types';
import { Alert, Badge, Button, EmptyState, PageLoader } from '../../components/ui';
import s from './cart.module.css';

/** Point 15: how long a customer has to pick a top-up product after removing the one added for them. */

function CartInner() {
  const { cart, loading, guest, updateItem, removeItem, clear, addItem, settle } = useCart();
  const { home } = useCatalog();
  const { show } = useToast();
  const { t, name } = useLanguage();
  const settings = useSettings();
  const { slot, slots, label } = useSlot();
  const accountQuote = useQuote(slot, cart?.total, undefined, settle);
  // A visitor's basket carries its own quote (priced for their chosen location).
  const pricedQuote = guest ? (cart?.quote ?? null) : accountQuote;
  // A quote for a different basket than the one on screen (priced before the last + / -) is never shown.
  const quote = pricedQuote && cart && Math.abs(pricedQuote.subtotal - cart.subtotal) < 0.5 ? pricedQuote : null;
  const [askLogin, setAskLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  // #35: the "See all products" half-page sheet over the cart.
  const [showAll, setShowAll] = useState(false);

  // Point 15: the shopping minimum for this customer's distance (₹199, ₹1199…)
  // comes first. Without a priced quote the shops' own minimums stand in.
  // The basket as a whole is what counts here (a top-up from another warehouse must not flip it).
  // The amount comes first: the points products appear only once the customer's own shopping has reached the
  // minimum for their distance (Rs 199 / 699 / 1199...). Paying the delivery fee in the nearest row does not count.
  const minMet = quote ? quote.subtotal >= quote.minOrder : (cart?.groups ?? []).every((g) => g.meetsMinOrder);
  // Checkout itself only needs the server's minimum rule (the nearest row may go under it with the fee).
  const canOrder = quote ? quote.meetsMinOrder : minMet;

  // The hidden points rule, client's order of things: nothing is added while they shop. Once the amount is
  // reached and the points are still short, the points products are shown. Only when they press "Proceed" with
  // the points still short is one added for them (in the quantity that completes the points), then on they go.
  const router = useRouter();
  const [topping, setTopping] = useState(false);
  const addMissingPoints = useCallback(async (): Promise<boolean> => {
    const pts = cart?.points;
    // Points only count once the shopping amount for this distance is reached: under it nothing is added.
    if (!pts?.enabled || pts.met || !minMet) return true;
    const id = pts.autoAddId ?? pts.suggestions[0]?.productId ?? null;
    if (!id) return false;
    setTopping(true);
    try {
      await addItem(String(id), id === pts.autoAddId ? Math.max(1, pts.autoAddQty) : 1);
      rememberAutoAdded(String(id));
      return true;
    } catch {
      return false;
    } finally {
      setTopping(false);
    }
  }, [cart?.points, addItem, minMet]);

  /*
   * PDF8, the points flow on this page:
   * 1. The moment the shopping minimum is reached with the points still short, the points product is added
   *    and the page scrolls down to the points products - no message, no timer yet.
   * 2. If the customer takes it out (or lowers it) the page scrolls down again, now with a message (English
   *    and Hindi) and a 20-second timer over the same products.
   * 3. Picking a product in time is fine; otherwise it is added again. While "See all products" is open the
   *    timer waits for the sheet to close, so the sheet keeps working after the 20 seconds.
   */
  const pts = cart?.points;
  const pointsShort = !!pts?.enabled && !pts.met && minMet;
  const [autoPhase, setAutoPhase] = useState<'none' | 'added' | 'countdown'>('none');
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(0);
  const [lastIds, setLastIds] = useState<Set<string>>(() => new Set());
  const [lastQty, setLastQty] = useState(1);
  const topUpRef = useRef<HTMLElement | null>(null);
  const adding = useRef(false);
  const scrollToTopUp = () => setTimeout(() => topUpRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  useEffect(() => {
    if (autoAddedId()) setAutoPhase('added');
  }, []);
  useEffect(() => {
    if (pts?.suggestions?.length) setLastIds(new Set(pts.suggestions.map((x) => String(x.productId))));
    if (pts?.autoAddQty) setLastQty(pts.autoAddQty);
  }, [pts]);
  const autoAdd = useCallback(async () => {
    if (adding.current) return false;
    adding.current = true;
    try {
      return await addMissingPoints();
    } finally {
      adding.current = false;
    }
  }, [addMissingPoints]);
  useEffect(() => {
    if (!cart || cart.itemCount === 0) {
      if (autoPhase !== 'none') {
        forgetAutoAdded();
        setAutoPhase('none');
      }
      return;
    }
    // Wait for the priced quote: the minimum for this distance decides whether anything is added.
    if (topping || adding.current || !quote) return;
    if (pointsShort && autoPhase === 'none') {
      void autoAdd().then((done) => {
        if (done) {
          setAutoPhase('added');
          scrollToTopUp();
        }
      });
    } else if (pointsShort && autoPhase === 'added') {
      setAutoPhase('countdown');
      setDeadline(Date.now() + PICK_SECONDS * 1000);
      setNow(Date.now());
      scrollToTopUp();
    } else if (!pointsShort && autoPhase === 'countdown') {
      // They picked a product (or the amount dropped under the minimum): no timer any more.
      setAutoPhase('added');
    }
  }, [cart, pointsShort, autoPhase, topping, autoAdd, quote]);
  useEffect(() => {
    if (autoPhase !== 'countdown') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [autoPhase]);
  const secondsLeft = autoPhase === 'countdown' ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
  useEffect(() => {
    if (autoPhase !== 'countdown' || secondsLeft > 0 || !pointsShort || showAll || topping || adding.current) return;
    void autoAdd().then((done) => {
      if (done) setAutoPhase('added');
    });
  }, [autoPhase, secondsLeft, pointsShort, showAll, topping, autoAdd]);
  const guardAuto = (_productId: string, action: () => void) => action();

  // Full product cards for the top-up rows (the cart itself only carries a summary of each).
  // 6-day aisles: only when EVERY item is from one does the cart take the slow promise.
  const allCartItems = cart ? cart.groups.flatMap((g) => g.items) : [];
  const sixDayOnly =
    allCartItems.length > 0 && allCartItems.every((i) => (i.deliveryDays ?? 0) > 1)
      ? allCartItems.reduce((m, i) => Math.max(m, i.deliveryDays ?? 0), 0)
      : 0;
  const topUpOpen = !!cart?.points.enabled && minMet && (!cart.points.met || autoPhase !== 'none');
  const [topProducts, setTopProducts] = useState<Product[] | null>(null);
  useEffect(() => {
    if (!topUpOpen || topProducts) return;
    fetchPointsProducts()
      .then(setTopProducts)
      .catch(() => setTopProducts([]));
  }, [topUpOpen, topProducts]);
  const suggestionIds = lastIds;

  const [tip, setTipState] = useState(0);
  useEffect(() => setTipState(getTip()), []);
  const chooseTip = (n: number) => {
    const next = tip === n ? 0 : n;
    setTipState(next);
    setTip(next);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      show(getErrorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !cart) return <PageLoader label="Loading your cart…" />;

  if (!cart || cart.itemCount === 0)
    return (
      <div className="page">
        <EmptyState
          icon="cart"
          title="Your cart is empty"
          body="Add what you need and we will deliver it in minutes."
          action={
            <Link href="/" className="btn btn-md btn-primary">
              Start shopping
              <Icon name="arrow-right" size={16} />
            </Link>
          }
        />
      </div>
    );

  const left = Math.max(0, cart.freeDeliveryAbove - cart.subtotal);
  // Only while a delivery charge is actually being paid.
  const freeGap = quote ? (quote.deliveryFee > 0 ? Math.ceil(quote.addForFree) : 0) : cart.deliveryFee > 0 ? Math.ceil(left) : 0;

  return (
    <div className="page rise" style={{ paddingTop: 22 }}>
      {/* The delivery promise is the headline of this page, so it sits centred
          and large rather than tucked under the title. */}
      <div className={s.eta}>
        <Icon name="bolt" size={20} />
        <span className={s.etaTime}>
          {/* The real promise comes from the distance: far addresses are next day or a few working days. */}
          {quote && quote.distanceKm !== null
            ? `${t('delivery')}: ${quoteDeliveryText(quote)}`
            : !guest && !accountQuote
            ? 'Calculating delivery time for your location…'
            : sixDayOnly > 1
            ? `${t('delivery')}: ${sixDayOnly} days`
            : quote && quote.days > 0
            ? `${t('delivery')}: ${quoteDeliveryText(quote)}`
            : slot === 'instant' && home
              ? `${t('delivery')}: ${shortDelivery(home)}`
              : `${t('delivery')}: ${label}`}
        </span>
      </div>
      {settings?.supportPhone ? (
        <a className={s.care} href={`tel:${settings.supportPhone}`}>
          <Icon name="phone" size={15} />
          {t('needHelp')} <b>{settings.supportPhone}</b>
        </a>
      ) : null}
      {/* Point 18: the header's delivery time is not repeated here. A same-day
          address only gets the other times on offer, as an optional change. */}
      {slots.length > 1 && !(quote && quote.distanceKm !== null && quote.days > 0) ? <DeliverySlots compact laterOnly /> : null}

      <div className="page-head">
        <div>
          <h1 className="h1">{t('yourCart')}</h1>
          <p className="body-sm">
            {cart.itemCount} item{cart.itemCount > 1 ? 's' : ''} in your cart
          </p>
        </div>
        <Button variant="ghost" size="sm" icon="trash" onClick={() => run(clear)}>
          Clear cart
        </Button>
      </div>

      {quote && !quote.meetsMinOrder ? (
        <Alert tone="bad">
          {quote.subtotal < quote.minOrder
            ? `कम से कम ₹${quote.minOrder} की खरीदारी करें - ₹${Math.ceil(quote.minOrder - quote.subtotal)} का सामान और जोड़ें। (Shop at least ₹${quote.minOrder} to check out — add ₹${Math.ceil(quote.minOrder - quote.subtotal)} more.)`
            : // The basket is big enough, but one warehouse's part of it is not.
              `Each delivery needs at least ₹${quote.minOrder}. Add more from the delivery marked below, or remove it.`}
        </Alert>
      ) : null}
      {quote?.belowMinPaysFee ? (
        <Alert tone="brand" icon="truck">
          {`₹${Math.ceil(quote.minOrder - quote.subtotal)} और जोड़ें तो delivery free। अभी भी order कर सकते हैं - ₹${quote.baseDeliveryFee} delivery charge लगेगा। (Add ₹${Math.ceil(quote.minOrder - quote.subtotal)} more for free delivery, or order now with the ₹${quote.baseDeliveryFee} delivery fee.)`}
        </Alert>
      ) : null}
      {quote?.longDistance ? (
        <Alert tone="brand" icon="truck">
          You are far from our warehouse, so delivery takes about {quote.days} days. Cash on delivery is not available for long distance.
        </Alert>
      ) : null}

      {cart.hasIssues ? (
        <Alert tone="bad">Some items need your attention — please review them below.</Alert>
      ) : quote ? (
        // Same as the app: how far from free delivery, by the admin's amount for this distance row.
        quote.deliveryFee > 0 && quote.addForFree <= 0 ? (
          // Long distance (past the last row): the per-product delivery charge always applies - never "free".
          <Alert tone="brand" icon="truck">{`इस दूरी पर डिलीवरी चार्ज ₹${quote.deliveryFee} लगेगा। Delivery charge for this distance: ₹${quote.deliveryFee}.`}</Alert>
        ) : freeGap > 0 ? (
          <Alert tone="brand" icon="truck">{`फ्री डिलीवरी के लिए ₹${freeGap} का सामान और जोड़ें। Add ₹${freeGap} more to get free delivery.`}</Alert>
        ) : (
          <Alert tone="ok" icon="truck">आपके ऑर्डर पर डिलीवरी फ्री है। Your order gets free delivery.</Alert>
        )
      ) : null}

      <div className="side-grid">
        <div className="stack" style={{ gap: 16 }}>
          {/* One basket: the warehouses filling it stay behind the scenes, so every item is in one list. */}
          {[cart.groups.length > 1 ? {
            ...cart.groups[0],
            shop: { ...cart.groups[0].shop, isOpen: cart.groups.every((x) => x.shop.isOpen) },
            items: cart.groups.flatMap((x) => x.items),
            subtotal: Math.round(cart.groups.reduce((n, x) => n + x.subtotal, 0) * 100) / 100,
            meetsMinOrder: true,
          } : cart.groups[0]].filter(Boolean).map((g) => (
            <section key={g.shop.id} className={`card ${s.shopCard}`}>
              <header className={s.shopHead}>
                <span className={s.shopIcon}>
                  <Icon name="store" size={17} />
                </span>
                <span className={`${s.shopName} clamp-1`}>Your items</span>
                {g.shop.isOpen ? null : <Badge tone="bad">Closed</Badge>}
              </header>

              {g.items.map((it) => (
                <div key={it.productId} className={s.line}>
                  <Link href={`/products/${it.slug}`} className={s.thumb}>
                    <Image src={it.image || it.art} alt="" width={96} height={96} className={fitClass(it.image, s.thumbArt)} unoptimized />
                  </Link>
                  <div className={s.lineBody}>
                    <Link href={`/products/${it.slug}`} className={`${s.lineName} clamp-2`}>
                      {name(it)}
                    </Link>
                    {it.unit ? <span className={s.lineUnit}>{it.unit}</span> : null}
                    {it.issue ? <span className={s.lineIssue}>{it.issue}</span> : null}
                    <div className={s.lineFoot}>
                      <QuantityStepper
                        size="sm"
                        quantity={it.quantity}
                        busy={busy}
                        onAdd={() => {}}
                        onIncrement={() => run(() => updateItem(it.productId, it.quantity + 1))}
                        onDecrement={() => guardAuto(it.productId, () => run(() => updateItem(it.productId, it.quantity - 1)))}
                      />
                      <button className={s.rm} onClick={() => guardAuto(it.productId, () => run(() => removeItem(it.productId)))} aria-label="Remove">
                        <Icon name="trash" size={15} />
                      </button>
                      <span className={`num ${s.lineTotal}`}>₹{it.lineTotal}</span>
                    </div>
                  </div>
                </div>
              ))}

              <footer className={s.shopFoot}>
                {!g.meetsMinOrder ? (
                  <span className={s.minWarn}>
                    <Icon name="info" size={14} />
                    Minimum order of ₹{g.shop.minOrderAmount}
                  </span>
                ) : (
                  <span className="body-sm">Item total</span>
                )}
                <span className="num" style={{ fontWeight: 700 }}>
                  ₹{g.subtotal}
                </span>
              </footer>
            </section>
          ))}
          {topUpOpen && (suggestionIds.size > 0 || (topProducts?.length ?? 0) > 0) ? (
            <section className={`card ${s.topup}`} ref={topUpRef} style={{ scrollMarginTop: 90 }}>
              {autoPhase === 'countdown' && pointsShort ? (
                <div className={s.autoMsg} role="status">
                  <span className={s.autoTimer} aria-label={`${secondsLeft} seconds left`}>
                    <Icon name="clock" size={16} /> 0:{String(secondsLeft).padStart(2, '0')}
                  </span>
                  <p>{autoRemovedMessage(lastQty).en}</p>
                  <p lang="hi">{autoRemovedMessage(lastQty).hi}</p>
                </div>
              ) : null}
              {/* Blinkit-style: the first products as full cards (ADD on the photo), then "See all". */}
              <div className={s.topupGrid}>
                {topProducts
                  ? topProducts
                      .filter((p) => !suggestionIds.size || suggestionIds.has(p.id))
                      .slice(0, 6)
                      .map((p) => <ProductCard key={p.id} product={p} compact />)
                  : Array.from({ length: 3 }).map((_, i) => <ProductCardSkeleton key={i} />)}
              </div>
              <button type="button" className={s.topupAll} onClick={() => setShowAll(true)}>
                {(cart.points.suggestions ?? []).some((x) => x.image || x.art) ? (
                  <span className={s.topupAllImgs} aria-hidden="true">
                    {cart.points.suggestions
                      .filter((x) => x.image || x.art)
                      .slice(0, 3)
                      .map((sg) => (
                        <span key={sg.productId} className={s.topupAllImg}>
                          <img src={sg.image || sg.art} alt="" />
                        </span>
                      ))}
                  </span>
                ) : null}
                See all products
                <Icon name="chevron-right" size={16} />
              </button>
            </section>
          ) : null}
        </div>

        <TopUpSheet open={showAll} onClose={() => setShowAll(false)} onlyIds={suggestionIds} />

        <aside className={`card side-sticky ${s.summary}`}>
          <h2 className="h3" style={{ marginBottom: 14 }}>
            Bill summary
          </h2>
          <Row label={t('itemTotal')} value={`₹${cart.subtotal}`} />
          <Row
            label={t('handling')}
            value={`₹${quote?.handlingFee ?? settings?.pricing?.handlingFee ?? 2}`}
          />
          {quote ? (
            <Row
              label={t('delivery')}
              value={quote.deliveryFee === 0 ? `${t('free')}` : `₹${quote.deliveryFee}`}
              good={quote.deliveryFee === 0}
              was={quote.deliveryFee === 0 && quote.baseDeliveryFee > 0 ? `₹${quote.baseDeliveryFee}` : undefined}
            />
          ) : (
            <Row label={t('delivery')} value="…" />
          )}
          {/* Blinkit-style: how far from free delivery, right under the delivery charge. */}
          {freeGap > 0 ? (
            <p className={s.freeHint}>
              ₹{freeGap} की और खरीदारी पर डिलीवरी फ्री
              <br />
              Shop for ₹{freeGap} more to get FREE delivery
            </p>
          ) : null}
          {quote && quote.twoHourFee > 0 ? <Row label="2 hour delivery" value={`₹${quote.twoHourFee}`} /> : null}
          <hr className="divider" style={{ margin: '12px 0' }} />
          {tip > 0 ? <Row label="Tip for delivery partner" value={`₹${tip}`} /> : null}
          <Row label={t('toPay')} value={quote ? `₹${quote.total + tip}` : '…'} big />
          <TipPicker tip={tip} onPick={chooseTip} />
          <GstBox />
          <div className={s.policy}>
            <b>Cancellation policy</b>
            <p>
              Orders cannot be cancelled once packed for delivery. If an item is damaged, missing or the order is delayed a lot, you get a refund.{' '}
              <Link href="/cancellation">Read the full policy</Link>
            </p>
          </div>
          {(() => {
            // Points short is not a block: pressing Proceed adds the points product first.
            const pointsFixable = cart.points.met || !!(cart.points.autoAddId ?? cart.points.suggestions[0]);
            const blocked = cart.hasIssues || !canOrder || !pointsFixable || topping;
            return (
              <div style={{ marginTop: 18 }}>
                <Link
                  href="/checkout"
                  className={`btn btn-lg btn-primary btn-full ${blocked ? s.off : ''}`}
                  aria-disabled={blocked}
                  onClick={async (e) => {
                    if (blocked) return e.preventDefault();
                    if (!cart.points.met && minMet) {
                      // Only now, at checkout, is the missing points product added; then continue.
                      e.preventDefault();
                      if (!(await addMissingPoints())) return;
                      if (guest) {
                        setAskLogin(true);
                        requestAnimationFrame(() => document.getElementById('ask-login')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
                      } else router.push('/checkout');
                      return;
                    }
                    // #23: browsing and the cart are open to everyone; an account is needed only to pay.
                    if (guest) {
                      e.preventDefault();
                      setAskLogin(true);
                      // The choice opens right under the button; keep it on screen.
                      requestAnimationFrame(() => document.getElementById('ask-login')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
                    }
                  }}
                >
                  {t('proceed')}
                  <Icon name="arrow-right" size={17} />
                </Link>
                {askLogin ? (
                  <div id="ask-login" className={s.ask} role="dialog" aria-labelledby="ask-login-title">
                    <button type="button" className={s.askClose} onClick={() => setAskLogin(false)} aria-label="Close">
                      <Icon name="x" size={18} />
                    </button>
                    <h2 id="ask-login-title" className="h3">
                      Create your account to continue
                    </h2>
                    <p className="body-sm" style={{ margin: '6px 0 14px' }}>
                      Your cart is saved. Make a free account (or sign in) and we will take you straight to payment.
                    </p>
                    <Link href="/signup?next=%2Fcheckout" className="btn btn-lg btn-primary btn-full">
                      Create account
                    </Link>
                    <Link href="/login?next=%2Fcheckout" className="btn btn-lg btn-outline btn-full" style={{ marginTop: 10 }}>
                      I already have an account
                    </Link>
                  </div>
                ) : null}
              </div>
            );
          })()}
          <p className={`body-sm ${s.safe}`}>
            <Icon name="shield" size={14} />
            Choose cash on delivery or online payment at checkout
          </p>
        </aside>
      </div>
    </div>
  );
}

function Row({ label, value, big, good, was }: { label: string; value: string; big?: boolean; good?: boolean; was?: string }) {
  return (
    <div className={s.row} data-big={big ? 'true' : 'false'}>
      <span>{label}</span>
      <span className={`num ${good ? s.good : ''}`}>
        {was ? <s className={s.was}>{was} </s> : null}
        {value}
      </span>
    </div>
  );
}

export default function CartPage() {
  return <CartInner />;
}

function TipPicker({ tip, onPick }: { tip: number; onPick: (n: number) => void }) {
  const [custom, setCustom] = useState('');
  return (
    <div className={s.tip}>
      <b>Tip your delivery partner</b>
      <p>Your kindness means a lot. 100% of the tip goes to the delivery partner.</p>
      <div className={s.tipRow}>
        {[10, 20, 30, 50].map((n) => (
          <button key={n} type="button" className={s.tipChip} data-on={tip === n} onClick={() => onPick(n)}>
            ₹{n}
          </button>
        ))}
        <input
          className={s.tipInput}
          inputMode="numeric"
          placeholder="Other"
          value={custom}
          onChange={(e) => setCustom(e.target.value.replace(/\D/g, '').slice(0, 3))}
          onBlur={() => {
            const n = Number(custom);
            if (n > 0) onPick(Math.min(500, n));
          }}
        />
      </div>
    </div>
  );
}

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Blinkit-style: the customer's GST number, right under the tip. It is saved on their profile and printed on the invoice under their name. */
function GstBox() {
  const { user, setUser } = useAuth();
  const { show } = useToast();
  const saved = user?.gstin ?? '';
  const [gst, setGst] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => setGst(saved), [saved]);
  if (!user) return null;
  const clean = gst.trim().toUpperCase();
  const save = async () => {
    setErr('');
    if (clean && !GSTIN.test(clean)) {
      setErr('Enter a valid 15-character GST number, e.g. 09ABCDE1234F1Z5');
      return;
    }
    setBusy(true);
    try {
      const u = await updateMe({ gstin: clean });
      setUser(u);
      try {
        localStorage.setItem('bingoor_user', JSON.stringify(u));
      } catch {
        /* private mode: the server copy is still updated */
      }
      show(clean ? 'GST number saved. It will show on your invoice.' : 'GST number removed', 'success');
    } catch (e) {
      setErr(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={s.tip}>
      <b>GST number (optional)</b>
      <p>Add your GST number and it will be printed on your invoice, just under your name.</p>
      <div className={s.tipRow}>
        <input
          className={s.gstInput}
          placeholder="e.g. 09ABCDE1234F1Z5"
          maxLength={15}
          autoCapitalize="characters"
          value={gst}
          onChange={(e) => setGst(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ''))}
        />
        <button type="button" className={s.tipChip} disabled={busy || clean === saved} onClick={save}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      {err ? <p style={{ color: 'var(--bad, #c0392b)' }}>{err}</p> : null}
    </div>
  );
}
