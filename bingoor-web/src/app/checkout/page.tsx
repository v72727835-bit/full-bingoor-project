'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { rememberAutoAdded } from '../../lib/pointsAuto';
import { addAddress, fetchAddresses, updateAddress, updateMe } from '../../api/account';
import { confirmOnlinePayment, placeOrder, PlaceResult } from '../../api/orders';
import { payWithRazorpay } from '../../lib/razorpay';
import { getErrorMessage } from '../../lib/client';
import { fitClass } from '../../lib/art';
import { Address, PayKey, PaymentOption } from '../../lib/types';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../context/LanguageContext';
import { useSlot } from '../../context/SlotContext';
import { getTip, setTip } from '../../lib/tip';
import { getDeliveryPoint } from '../../lib/deliveryPoint';
import { metresBetween } from '../../lib/geo';
import { useQuote } from '../../lib/useQuote';
import { useCatalog } from '../../context/CatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { AddressForm } from '../../components/AddressForm';
import { quoteDeliveryText, shortDelivery } from '../../lib/deliveryText';
import { Icon, IconName } from '../../components/Icon';
import { RequireAuth } from '../../components/RequireAuth';
import { Alert, Badge, Button, EmptyState, Field, Input, PageLoader, Textarea } from '../../components/ui';
import s from './checkout.module.css';

/*
 * #36: six ways to pay. Each shows what it costs once it is picked, and the (?)
 * next to it gives the charge as a percent. The charge is added to the bill.
 * The names, notes and percents come from the admin panel.
 */
const PAY_ICON: Record<PayKey, IconName> = { upi: 'bolt', cod: 'wallet', debit: 'shield', netbanking: 'store', credit: 'shield', rupay: 'shield' };
const FALLBACK_OPTIONS: PaymentOption[] = [
  { key: 'upi', label: 'UPI ID / UPI scanner', note: 'PhonePe, Google Pay, Paytm, BHIM, CRED UPI or any UPI app / scanner - free', pct: 0 },
  { key: 'cod', label: 'Cash on delivery', note: 'Free', pct: 0 },
  { key: 'debit', label: 'Debit card', pct: 0.4, highPct: 0.9, highFrom: 2000 },
  { key: 'netbanking', label: 'Net banking', pct: 1.8 },
  { key: 'credit', label: 'Credit card', pct: 2 },
  { key: 'rupay', label: 'RuPay debit card', note: 'Free', pct: 0 },
];

function pctText(o: PaymentOption): string {
  if (!o.pct && !o.highPct) return 'No extra charge';
  if (o.highPct !== undefined && o.highFrom) return `${o.pct}% up to ₹${o.highFrom - 1} shopping, ${o.highPct}% from ₹${o.highFrom}`;
  return `${o.pct}% of the total bill`;
}

function CheckoutInner() {
  const router = useRouter();
  const { cart, refresh, settle, addItem } = useCart();
  const { home } = useCatalog();
  const settings = useSettings();
  const { show } = useToast();
  const { user } = useAuth();
  const { t } = useLanguage();
  const { slot, label } = useSlot();
  const options = settings?.paymentOptions?.length ? settings.paymentOptions : FALLBACK_OPTIONS;
  const onlineOn = !!settings?.onlinePaymentOn;

  const [list, setList] = useState<Address[] | null>(null);
  const [picked, setPicked] = useState('');
  const [adding, setAdding] = useState(false);
  // A saved address being changed, and whether its map opens straight away.
  const [editing, setEditing] = useState<{ address: Address; map: boolean } | null>(null);
  useEffect(() => {
    if (editing) document.getElementById('delivery-address')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [editing]);
  const [opt, setOpt] = useState<PayKey>('cod');
  const [tipFor, setTipFor] = useState<PayKey | null>(null);
  // #35: the tip picked on the cart page.
  const [tip, setTipAmount] = useState(0);
  useEffect(() => setTipAmount(getTip()), []);
  const pay: 'cod' | 'online' = opt === 'cod' ? 'cod' : 'online';
  const setPay = (v: 'cod' | 'online') => setOpt((cur) => (v === 'cod' ? 'cod' : cur === 'cod' ? 'upi' : cur));
  const [note, setNote] = useState('');
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState('');
  // Why the last attempt to place the order failed; shown right above the button, where the customer is looking.
  const [placeError, setPlaceError] = useState('');
  const errorBox = useRef<HTMLDivElement>(null);
  // Phone screens: the details (address, billing, instructions) and the payment are two pages, like the
  // client had it - "Continue to payment" opens the payment page, the phone's Back returns to the details.
  // Desktop keeps one page. The step lives in the URL hash so Back / Forward work.
  const [step, setStep] = useState<'details' | 'pay'>('details');
  useEffect(() => {
    const sync = () => setStep(window.location.hash === '#payment' ? 'pay' : 'details');
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [step]);
  const [landmark, setLandmark] = useState('');
  const [email, setEmail] = useState('');
  const quote = useQuote(slot, cart?.total, picked || undefined);
  // Reaching checkout with the points still short (e.g. a saved link): the points product is added here, once,
  // in the quantity that completes them - the same thing pressing Proceed in the cart does.
  const pointsAdded = useRef(false);
  useEffect(() => {
    const pts = cart?.points;
    // Only once the shopping amount for this distance is reached (Rs 199...): under it nothing is added.
    if (!pts?.enabled || pts.met || pointsAdded.current || !quote || quote.subtotal < quote.minOrder) return;
    const id = pts.autoAddId ?? pts.suggestions[0]?.productId;
    if (!id) return;
    pointsAdded.current = true;
    addItem(String(id), id === pts.autoAddId ? Math.max(1, pts.autoAddQty) : 1)
      .then(() => rememberAutoAdded(String(id)))
      .catch(() => undefined);
  }, [cart?.points, addItem, quote]);

  // Admin payment-mode edits must be reflected on entering checkout or
  // returning to it from another tab, even when the cart total is unchanged.
  useEffect(() => {
    void refresh();
    const update = () => { void refresh(); };
    window.addEventListener('focus', update);
    return () => window.removeEventListener('focus', update);
  }, [refresh]);
  useEffect(() => { setPlaceError(''); }, [pay, picked, cart]);

  // Billing details: the landmark of the chosen address and an optional email,
  // each filled in from what we already know.
  useEffect(() => {
    setLandmark(list?.find((a) => a.id === picked)?.landmark ?? '');
  }, [list, picked]);
  useEffect(() => {
    setEmail((cur) => cur || (user as { email?: string } | null)?.email || '');
  }, [user]);

  // Point 8 (declared before the effects below: a component that returns early
  // must not leave this unset when an effect reads it): COD switched off after the admin's daily cut-off (IST). Trust the
  // server flag and also recompute live so it flips at the cut-off minute.
  const codCut = settings?.codCutoff;
  const codTimeBlocked = (() => {
    if (!codCut?.enabled) return false;
    if (codCut.blocked) return true;
    const [h, m] = (codCut.time || '19:00').split(':').map((n) => Number(n));
    const cutoffMin = (Number.isFinite(h) ? h : 19) * 60 + (Number.isFinite(m) ? m : 0);
    const local = new Date(Date.now() + 330 * 60_000);
    return local.getUTCHours() * 60 + local.getUTCMinutes() >= cutoffMin;
  })();
  const codTimeMessage = codCut?.message || 'After 7 PM COD option is not available';

  // Pick the payment method the cart allows: a cash-only item needs COD, an online-only item needs online payment.
  useEffect(() => {
    const items = (cart?.groups ?? []).flatMap((g) => g.items);
    const noCod = items.some((i) => i.codAvailable === false);
    const noOnline = items.some((i) => i.onlineAvailable === false);
    if (((noCod && !noOnline) || codTimeBlocked) && settings?.onlinePaymentOn) setPay('online');
    else if (noOnline && !noCod) setPay('cod');
  }, [cart, settings?.onlinePaymentOn, codTimeBlocked]);

  // Blinkit-style: the order goes to where the customer is right now. A saved
  // address at the current location (within ~150 m) is picked for them; when
  // none is, the address form opens already filled from the current location
  // and they only add the flat / house number.
  const [awayFromSaved, setAwayFromSaved] = useState(false);
  const load = useCallback(async (first = false) => {
    const data = await fetchAddresses();
    setList(data);
    const here = getDeliveryPoint();
    const near = here
      ? data
          .filter((a) => a.location)
          .map((a) => ({ a, m: metresBetween(here, a.location!) }))
          .sort((x, y) => x.m - y.m)[0]
      : undefined;
    const atHere = near && near.m <= 150 ? near.a : undefined;
    setPicked((cur) => cur || atHere?.id || data.find((a) => a.isDefault)?.id || data[0]?.id || '');
    // Only a fresh GPS fix counts as "where I am"; a searched area does not open the form.
    if (first && here?.address && data.length > 0 && !atHere) {
      setAwayFromSaved(true);
      setAdding(true);
    }
  }, []);

  useEffect(() => {
    load(true).catch((e) => {
      setError(getErrorMessage(e));
      setList([]);
    });
  }, [load]);

  if (!list) return <PageLoader label="Preparing checkout…" />;

  if (!cart || cart.itemCount === 0)
    return (
      <div className="page">
        <EmptyState
          icon="cart"
          title="Your cart is empty"
          body="Add a few items before you check out."
          action={
            <Link href="/" className="btn btn-md btn-primary">
              Start shopping
            </Link>
          }
        />
      </div>
    );

  // Items from aisles where the admin turned cash on delivery off.
  const codBlocked = cart.groups
    .flatMap((g) => g.items)
    .filter((i) => i.codAvailable === false)
    .map((i) => i.name);
  // Items the shop sells for cash only.
  const onlineBlocked = cart.groups
    .flatMap((g) => g.items)
    .filter((i) => i.onlineAvailable === false)
    .map((i) => i.name);
  const incompatiblePayments = codBlocked.length > 0 && onlineBlocked.length > 0;
  // #37: past the last distance band the warehouse will not send a rider out
  // carrying cash, so COD is refused however the cart is made up.
  // quote.codAllowed is also false when an item's category has no COD - that case has its own message below.
  const codTooFar = quote ? quote.codAllowed === false && (quote.longDistance === true || codBlocked.length === 0) : false;
  const farCodMessage = quote?.codMessage || 'For long distance "COD" option is not available';
  const subtotalShort = quote ? !quote.meetsMinOrder : false;

  const place = async () => {
    setError('');
    setPlaceError('');
    setPlacing(true);
    try {
      const current = list.find((a) => a.id === picked);
      // An address saved without a map pin borrows the customer's current location,
      // so the order is priced and timed for the same distance the cart showed.
      const here = current && !current.location ? getDeliveryPoint() : null;
      const patch = {
        ...(current && landmark.trim() !== (current.landmark ?? '') ? { landmark: landmark.trim() || undefined } : {}),
        ...(here ? { location: { lat: here.lat, lng: here.lng } } : {}),
      };
      if (Object.keys(patch).length) await updateAddress(picked, patch).catch(() => undefined);
      const known = (user as { email?: string } | null)?.email ?? '';
      if (email.trim() && email.trim() !== known) await updateMe({ email: email.trim() }).catch(() => undefined);
      await settle();
      let result: PlaceResult = await placeOrder(picked, pay, note.trim() || undefined, slot, opt, tip);
      if (result.kind === 'pay') {
        // The money is taken first; the orders are only created once the server has checked the payment.
        const paid = await payWithRazorpay({
          keyId: result.keyId,
          orderId: result.razorpayOrderId,
          amountPaise: result.amount,
          name: user?.name ?? '',
          phone: user?.phone,
          email: email.trim() || undefined,
          method: result.payOption,
        });
        result = await confirmOnlinePayment(paid);
      }
      if (result.kind !== 'placed') throw new Error('Could not place the order. Please try again.');
      setTip(0);
      await refresh();
      // Several warehouses can mean several orders; the list shows all of them.
      router.replace(result.count > 1 ? '/orders?placed=1' : `/orders/${result.order.id}?placed=1`);
    } catch (e) {
      // Errors from the payment window are plain Errors with a readable message.
      const msg = e instanceof Error && !('isAxiosError' in e) ? e.message : getErrorMessage(e);
      setPlaceError(msg);
      show(msg, 'error');
      // Bring the reason into view: the button is far from the top of a long page.
      setTimeout(() => errorBox.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    } finally {
      setPlacing(false);
    }
  };

  const showForm = adding || list.length === 0 || !!editing;
  // The same promise the cart showed: far addresses are next day or a few working days.
  const etaText =
    quote && (quote.distanceKm !== null || quote.days > 0)
      ? quoteDeliveryText(quote)
      : slot === 'instant' && home ? shortDelivery(home) : label;
  const chosen = options.find((o) => o.key === opt);
  const payFee = quote?.paymentFees?.[opt] ?? 0;
  const toPay = Math.round(((quote ? quote.total : cart.total) + payFee + tip) * 100) / 100;

  // Everything that stops the button from working, in plain words, so it is never a silent grey button.
  const pickedAddress = list.find((a) => a.id === picked);
  const blockers: string[] = [];
  if (showForm) blockers.push('Save your delivery address first: fill in the address form and press “Save address”.');
  // A missing map pin no longer blocks the order — a typed address with a PIN is
  // enough; the pin only sharpens the delivery distance when the customer shares it.
  const pinMissing = !!pickedAddress && !pickedAddress.location;
  if (cart.hasIssues) blockers.push('Some items in your cart need attention. Go back to the cart and fix the items marked in red.');
  if (!cart.points.met && quote && quote.subtotal >= quote.minOrder) blockers.push('Add 1 product from the list below your cart to continue.');
  if (quote && !quote.meetsMinOrder) {
    blockers.push(
      quote.subtotal < quote.minOrder
        ? `The minimum order is ₹${quote.minOrder}. Add ₹${Math.max(1, Math.ceil(quote.minOrder - quote.subtotal))} more to continue.`
        : `Each delivery needs at least ₹${quote.minOrder}. Go back to the cart and add more to the smaller delivery, or remove it.`,
    );
  }
  const generalCount = blockers.length;
  if (pay === 'cod' && codTooFar) blockers.push(farCodMessage);
  if (pay === 'cod' && codTimeBlocked) blockers.push(codTimeMessage);
  if (incompatiblePayments) blockers.push('This cart contains both COD-only and online-only items. Place separate orders for these items.');
  else if (pay === 'cod' && codBlocked.length > 0) blockers.push(`Cash on delivery is not available for: ${codBlocked.join(', ')}.`);
  else if (pay === 'online' && onlineBlocked.length > 0) blockers.push(`Online payment is not available for: ${onlineBlocked.join(', ')}. Choose Cash on Delivery.`);

  return (
    <div className="page rise" style={{ paddingTop: 22 }}>
      <h1 className="h1" style={{ marginBottom: 4 }}>
        Checkout
      </h1>
      <p className="body-sm" style={{ marginBottom: 24 }}>
        Confirm your address, choose a payment method and place your order.
      </p>

      {error ? <Alert tone="bad">{error}</Alert> : null}

      <div className="side-grid" data-step={step}>
        <div className="stack" style={{ gap: 22 }}>
          {step === 'pay' ? (
            <button type="button" className={`${s.mOnly} ${s.backStep}`} onClick={() => window.history.back()}>
              <Icon name="chevron-left" size={16} /> Back to address &amp; details
            </button>
          ) : null}
          <section id="delivery-address" className={`card card-pad ${s.mDetails}`}>
            <div className={s.secHead}>
              <span className={s.step}>1</span>
              <h2 className="h3">Delivery address</h2>
              {!showForm ? (
                <span className={s.secAction}>
                  <Button variant="ghost" size="sm" icon="plus" onClick={() => setAdding(true)}>
                    Add new
                  </Button>
                </span>
              ) : null}
            </div>

            {showForm && awayFromSaved && adding ? (
              <p className="body-sm" style={{ marginBottom: 12 }}>
                You are not at any of your saved addresses, so we will deliver to your <b>current location</b>. Just add your flat / house number and
                save. Want it at a saved address instead? Tap Cancel.
              </p>
            ) : null}
            {editing ? (
              <AddressForm
                key={editing.address.id}
                initial={editing.address}
                openMap={editing.map}
                onSubmit={async (body) => {
                  await updateAddress(editing.address.id, body);
                  await load();
                  setPicked(editing.address.id);
                  setEditing(null);
                }}
                onCancel={() => setEditing(null)}
              />
            ) : showForm ? (
              <AddressForm
                onSubmit={async (body) => {
                  const a = await addAddress({ ...body, isDefault: body.isDefault || list.length === 0 });
                  await load();
                  setPicked(a.id);
                  setAdding(false);
                }}
                onCancel={
                  list.length
                    ? () => {
                        setAdding(false);
                        setAwayFromSaved(false);
                      }
                    : undefined
                }
              />
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {list.map((a) => (
                  <label key={a.id} className={s.pick} data-on={picked === a.id}>
                    <input type="radio" name="address" checked={picked === a.id} onChange={() => setPicked(a.id)} />
                    <span className={s.pickBody}>
                      <span className={s.pickTop}>
                        <b className={s.cap}>{a.label}</b>
                        {a.isDefault ? <Badge>Default</Badge> : null}
                      </span>
                      <span className={s.pickWho}>
                        {a.name} · {a.phone}
                      </span>
                      <span className={s.pickAddr}>
                        {[a.line1, a.line2, a.landmark, a.city, a.state, a.pincode].filter(Boolean).join(', ')}
                      </span>
                    </span>
                    {/* A saved address can always be changed here. */}
                    <button
                      type="button"
                      className={s.editBtn}
                      onClick={(e) => {
                        e.preventDefault();
                        setPicked(a.id);
                        setEditing({ address: a, map: false });
                      }}
                    >
                      <Icon name="edit" size={14} />
                      Edit
                    </button>
                  </label>
                ))}
              </div>
            )}
          </section>

          {!showForm ? (
            <section className={`card card-pad ${s.mDetails}`}>
              <div className={s.secHead}>
                <span className={s.step}>2</span>
                <h2 className="h3">Billing details</h2>
              </div>
              <p className="body-sm" style={{ marginBottom: 12 }}>
                Your name and phone come from the address above. Add a landmark so the rider finds you, and an email if you want the bill sent there.
              </p>
              {pickedAddress ? (
                <div style={{ marginBottom: 14 }}>
                  <Button variant="outline" size="sm" icon="pin" onClick={() => setEditing({ address: pickedAddress, map: true })}>
                    Open map and set your home address
                  </Button>
                </div>
              ) : null}
              <div className="two-col">
                <Field label="Landmark name">
                  <Input value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Near the temple" />
                </Field>
                <Field label="Email id" hint="optional">
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                </Field>
              </div>
            </section>
          ) : null}

          <section id="payment" className={`card card-pad ${s.mPay}`}>
            <div className={s.secHead}>
              <span className={s.step}>3</span>
              <h2 className="h3">Payment</h2>
            </div>
            {/* The delivery time is picked on the cart page; checkout only repeats it. */}
            <p className={`body-sm ${s.hint}`} style={{ marginBottom: 14 }}>
              <Icon name="clock" size={13} />
              Delivery time: {etaText}
            </p>
            {/* Shown whatever option is ticked: checkout switches to online by itself, so tying these to COD hid them. */}
            {codTooFar ? (
              <div style={{ marginBottom: 14 }}>
                <Alert tone="bad" icon="wallet">
                  {farCodMessage}
                </Alert>
              </div>
            ) : null}
            {codTimeBlocked && !codTooFar ? (
              <div style={{ marginBottom: 14 }}>
                <Alert tone="bad" icon="wallet">
                  {codTimeMessage}
                </Alert>
              </div>
            ) : null}
            {codBlocked.length > 0 && !codTooFar && !incompatiblePayments ? (
              <div style={{ marginBottom: 14 }}>
                <Alert tone="bad" icon="wallet">
                  {(settings?.codMessage || 'Cash on delivery is not available for this product. You can buy other products with COD.').replace(/\s+/g, ' ').replace(/ \./g, '.')}{' '}
                  ({codBlocked.join(', ')})
                </Alert>
              </div>
            ) : null}
            {onlineBlocked.length > 0 && !incompatiblePayments && pay === 'online' ? (
              <div style={{ marginBottom: 14 }}>
                <Alert tone="bad" icon="wallet">
                  Online payment is not available for some items in this order ({onlineBlocked.join(', ')}). Please pay by Cash on Delivery.
                </Alert>
              </div>
            ) : null}
            <div className={s.pays}>
              {options.map((o) => {
                const online = o.key !== 'cod';
                const off = (online && (!onlineOn || onlineBlocked.length > 0)) || (!online && (codBlocked.length > 0 || codTooFar || codTimeBlocked));
                const fee = quote?.paymentFees?.[o.key] ?? 0;
                const on = opt === o.key;
                return (
                  <label key={o.key} className={s.pay} data-on={on} style={off ? { opacity: 0.5 } : undefined}>
                    <input type="radio" name="pay" checked={on} disabled={(online && (!onlineOn || onlineBlocked.length > 0)) || (!online && (codBlocked.length > 0 || codTimeBlocked))} onChange={() => setOpt(o.key)} />
                    <span className={s.payIcon}>
                      <Icon name={PAY_ICON[o.key]} size={19} />
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className={s.payTitle}>
                        {o.label}
                        <button
                          type="button"
                          className={s.payQ}
                          aria-label={`Charges for ${o.label}`}
                          onClick={(e) => {
                            e.preventDefault();
                            setTipFor((cur) => (cur === o.key ? null : o.key));
                          }}
                        >
                          ?
                        </button>
                      </span>
                      {tipFor === o.key ? <span className={s.payBody}>{pctText(o)}</span> : null}
                      {online && !onlineOn ? <span className={s.payBody}>Coming soon</span> : null}
                      {on ? (
                        <span className={s.payFee}>
                          {o.key === 'cod' && codTooFar ? farCodMessage : o.key === 'cod' && codBlocked.length > 0 ? 'Not available for some items in your cart' : o.key === 'cod' && codTimeBlocked ? codTimeMessage : fee > 0 ? `${o.label} charges: ₹${fee}` : o.note || 'Free'}
                        </span>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </div>

          </section>

          <section className={`card card-pad ${s.mDetails}`}>
            <div className={s.secHead}>
              <span className={s.step}>4</span>
              <h2 className="h3">Delivery instructions</h2>
            </div>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: call at the gate, second floor"
              rows={3}
            />
          </section>
        </div>

        <aside className={`card side-sticky ${s.summary}`}>
          <h2 className="h3" style={{ marginBottom: 14 }}>
            Order summary
          </h2>

          <div className={s.items}>
            {cart.groups
              .flatMap((g) => g.items)
              .map((it) => (
                <div key={it.productId} className={s.item}>
                  <span className={s.itemArt}>
                    <Image
                      src={it.image || it.art}
                      alt=""
                      width={30}
                      height={30}
                      className={fitClass(it.image, s.itemArtImg)}
                      unoptimized
                    />
                    <span className={`num ${s.itemQty}`}>{it.quantity}</span>
                  </span>
                  <span className={`${s.itemName} clamp-1`}>{it.name}</span>
                  <span className={`num ${s.itemPrice}`}>₹{it.lineTotal}</span>
                </div>
              ))}
          </div>

          <hr className="divider" style={{ margin: '14px 0' }} />

          <Row label={t('itemTotal')} value={`₹${cart.subtotal}`} />
          <Row label={t('handling')} value={`₹${quote?.handlingFee ?? 2}`} />
          <Row
            label={t('delivery')}
            value={(quote ? quote.deliveryFee : cart.deliveryFee) === 0 ? t('free') : `₹${quote ? quote.deliveryFee : cart.deliveryFee}`}
            good={(quote ? quote.deliveryFee : cart.deliveryFee) === 0}
          />
          {quote && quote.twoHourFee > 0 ? <Row label="2 hour delivery" value={`₹${quote.twoHourFee}`} /> : null}
          {payFee > 0 ? <Row label={`${chosen?.label ?? 'Payment'} charges`} value={`₹${payFee}`} /> : null}
          {tip > 0 ? <Row label="Tip for delivery partner" value={`₹${tip}`} /> : null}
          <hr className="divider" style={{ margin: '12px 0' }} />
          <Row label={t('toPay')} value={`₹${toPay}`} big />
          {quote && quote.addForFree > 0 ? (
            <p className={`body-sm ${s.hint}`}>For free delivery, shop ₹{quote.freeAbove} — add ₹{quote.addForFree} more.</p>
          ) : null}

          <div style={{ marginTop: 18 }}>
            {step === 'details' ? (
              <span className={s.mOnlyBlock}>
                <Button full size="lg" disabled={!picked || showForm || generalCount > 0} onClick={() => { window.location.hash = 'payment'; }}>
                  Continue to payment · ₹{toPay}
                </Button>
              </span>
            ) : null}
            <span className={step === 'details' ? s.deskOnlyBlock : undefined}>
              <Button
                full
                size="lg"
                loading={placing}
                disabled={!picked || blockers.length > 0}
                onClick={place}
              >
                {t('placeOrder')} · ₹{toPay}
              </Button>
            </span>
          </div>

          {blockers.length > 0 ? (
            // On the phone's details page only what that page can fix; the payment reasons show on the payment page.
            <div className={`${s.blockers} ${generalCount === 0 && step === 'details' ? s.deskOnlyBlock : ''}`} role="alert">
              <b>Your order cannot be placed yet:</b>
              <ul>
                {blockers.map((b, i) => (
                  <li key={b} className={i >= generalCount && step === 'details' ? s.deskOnlyBlock : undefined}>{b}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {placeError ? (
            <div className={s.blockers} role="alert" ref={errorBox}>
              <b>The order was not placed:</b>
              <p style={{ margin: '6px 0 0' }}>{placeError}</p>
            </div>
          ) : null}

          {pinMissing && !showForm ? (
            <p className={`body-sm ${s.hint}`}>
              <Icon name="pin" size={13} />
              Tip: add a map pin to this address (edit it and tap “Use my current location”) for faster, more accurate delivery. It’s optional.
            </p>
          ) : null}

          {showForm ? null : (
            <p className={`body-sm ${s.hint}`}>
              <Icon name="bolt" size={13} />
              Delivery time: {etaText}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

function Row({ label, value, big, good }: { label: string; value: string; big?: boolean; good?: boolean }) {
  return (
    <div className={s.row} data-big={big ? 'true' : 'false'}>
      <span>{label}</span>
      <span className={`num ${good ? s.good : ''}`}>{value}</span>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <RequireAuth>
      <CheckoutInner />
    </RequireAuth>
  );
}
