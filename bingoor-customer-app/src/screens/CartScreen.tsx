import { Ionicons } from '@react-native-vector-icons/ionicons/static';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useCart } from '../context/CartContext';
import { PICK_SECONDS, autoAddedId, autoRemovedMessage, forgetAutoAdded, rememberAutoAdded } from '../store/pointsAuto';
import type { TabScreenProps } from '../navigation/TabsContext';
import { useGoToTab } from '../navigation/TabsContext';
import type { AppNav } from '../navigation/types';
import { useHomeQuery } from '../store/catalogApi';
import { deliveryPointParams, useDeliveryPointKey } from '../store/deliveryPoint';
import { CartQuote, fetchCartQuote } from '../api/orders';
import { TipPicker } from '../components/TipPicker';
import { GstBox } from '../components/GstBox';
import { useTip } from '../store/tip';
import { WEB_URL } from '../config';
import { quoteDeliveryText, shortDelivery } from '../utils/delivery';
import { colors, currency, gutter, ms, radius, space, themed } from '../theme';
import { CartGroup, CartItem } from '../types';
import { AppHeader } from '../ui/AppHeader';
import { Button } from '../ui/Button';
import { Banner, EmptyState } from '../ui/Feedback';
import { SmartImage } from '../ui/SmartImage';
import { Stepper } from '../ui/Stepper';
import { CartPoints, suggestionAsProduct } from '../components/CartPoints';
import { Txt } from '../ui/Text';

const ISSUE_TEXT: Record<string, string> = {
  unavailable: 'No longer available',
  out_of_stock: 'Out of stock',
  insufficient_stock: 'Not enough stock left',
};

export function CartScreen({ active }: TabScreenProps) {
  const navigation = useNavigation<AppNav>();
  const goToTab = useGoToTab();
  const { cart, loading, refresh, setQuantity, remove, clear, add, pending, settle } = useCart();
  // A quantity change still on its way to the server: the bill waits for it, so it is never priced on the old basket.
  const cartBusy = pending.size > 0;
  // Checkout stays grey until the cart-points rule is met.
  const pointsShort = !!cart.points?.enabled && !cart.points.met;
  const area = useDeliveryPointKey();
  const { data: home } = useHomeQuery(area);

  // 6-day aisles: the basket only takes the slow promise when EVERY item is from
  // one. Mixed with anything else, the customer's location decides the time.
  const cartItems = cart.groups.flatMap((g) => g.items);
  const allSlow = cartItems.length > 0 && cartItems.every((i) => (i.deliveryDays ?? 0) > 1);
  const slowDays = allSlow ? cartItems.reduce((max, i) => Math.max(max, i.deliveryDays ?? 0), 0) : 0;

  // The shopping minimum for this customer's distance (e.g. Rs 199 nearby, Rs 1199 far), the same
  // rule the website shows first. Without a priced quote the shops' own minimums stand in.
  const [rawQuote, setMinQuote] = useState<CartQuote | null>(null);
  const tip = useTip();
  useEffect(() => {
    if (!active || cart.itemCount === 0 || cartBusy) return;
    let live = true;
    setMinQuote(null);
    // Price the basket only after every + / - has reached the server (else the old quantity is priced).
    settle()
      .then(() => fetchCartQuote(deliveryPointParams()))
      .then((q) => { if (live) setMinQuote(q); })
      .catch(() => { if (live) setMinQuote(null); });
    return () => { live = false; };
  }, [active, area, cart.subtotal, cart.itemCount, cartBusy, settle]);
  // A quote for a different basket than the one on screen is never shown (e.g. priced before the last +).
  const minQuote = rawQuote && Math.abs(rawQuote.subtotal - cart.subtotal) < 0.5 ? rawQuote : null;
  // The nearest distance row lets a smaller basket go with the delivery fee, so the server decides.
  // The amount comes first: the points products appear only once the customer's own shopping reaches the
  // minimum for their distance. Paying the delivery fee in the nearest row does not count as reaching it.
  const amountMet = minQuote ? minQuote.subtotal >= minQuote.minOrder : cart.groups.every((g) => g.meetsMinOrder);
  // Ordering itself only needs the server's rule (the nearest row may go under the minimum with the fee).
  const minMet = minQuote ? minQuote.meetsMinOrder : amountMet;
  // Points short is not a block: Proceed adds the points product first (in the quantity that completes them).
  const [topping, setTopping] = useState(false);
  // The points product as a card product, so it shows in the basket at once (not after the server answers).
  const asProduct = useCallback((id: string) => {
    const sg = cart.points?.suggestions.find((x) => x.productId === id);
    return sg ? suggestionAsProduct(sg, cart) : undefined;
  }, [cart]);
  const proceed = async () => {
    const pts = cart.points;
    // Only once the shopping amount for this distance is reached (Rs 199...): under it nothing is added.
    if (pts?.enabled && !pts.met && amountMet) {
      const id = pts.autoAddId ?? pts.suggestions[0]?.productId;
      if (!id) return;
      setTopping(true);
      try {
        await add(id, id === pts.autoAddId ? Math.max(1, pts.autoAddQty ?? 1) : 1, undefined, asProduct(id));
        rememberAutoAdded(id);
      } catch {
        setTopping(false);
        return;
      }
      setTopping(false);
    }
    navigation.navigate('Checkout');
  };
  /*
   * PDF8, the points flow in the cart:
   * 1. The moment the shopping minimum is reached with the points still short, the points product is added
   *    and the cart scrolls down to the points products - no message, no timer yet.
   * 2. If the customer takes it out (or lowers it) the cart scrolls down again, now with a message (English
   *    and Hindi) and a 20-second timer over the same products.
   * 3. Picking a product in time is fine; otherwise it is added again. While "See all products" is open the
   *    timer waits for the sheet to close, so the sheet keeps working after the 20 seconds.
   */
  const short = pointsShort && amountMet;
  const [autoPhase, setAutoPhase] = useState<'none' | 'added' | 'countdown'>(() => (autoAddedId() ? 'added' : 'none'));
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [lastQty, setLastQty] = useState(1);
  useEffect(() => {
    if (cart.points?.autoAddQty) setLastQty(cart.points.autoAddQty);
  }, [cart.points?.autoAddQty]);
  const scrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const pointsY = useRef(0);
  const adding = useRef(false);
  const scrollToPoints = () => setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, pointsY.current - 12), animated: true }), 250);
  const autoAdd = useCallback(async (): Promise<boolean> => {
    const pts = cart.points;
    const id = pts?.autoAddId ?? pts?.suggestions[0]?.productId;
    if (!id || adding.current) return false;
    adding.current = true;
    setTopping(true);
    try {
      await add(id, id === pts?.autoAddId ? Math.max(1, pts?.autoAddQty ?? 1) : 1, undefined, asProduct(id));
      rememberAutoAdded(id);
      return true;
    } catch {
      return false;
    } finally {
      adding.current = false;
      setTopping(false);
    }
  }, [cart.points, add, asProduct]);
  useEffect(() => {
    if (!active) return;
    if (cart.itemCount === 0) {
      if (autoPhase !== 'none') {
        forgetAutoAdded();
        setAutoPhase('none');
      }
      return;
    }
    if (topping || adding.current || !minQuote) return;
    if (short && autoPhase === 'none') {
      void autoAdd().then((done) => {
        if (done) {
          setAutoPhase('added');
          scrollToPoints();
        }
      });
    } else if (short && autoPhase === 'added') {
      setAutoPhase('countdown');
      setDeadline(Date.now() + PICK_SECONDS * 1000);
      setNow(Date.now());
      scrollToPoints();
    } else if (!short && autoPhase === 'countdown') {
      setAutoPhase('added');
    }
  }, [active, cart.itemCount, short, autoPhase, topping, minQuote, autoAdd]);
  useEffect(() => {
    if (autoPhase !== 'countdown') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [autoPhase]);
  const secondsLeft = autoPhase === 'countdown' ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
  useEffect(() => {
    if (autoPhase !== 'countdown' || secondsLeft > 0 || !short || sheetOpen || topping || adding.current) return;
    void autoAdd().then((done) => {
      if (done) setAutoPhase('added');
    });
  }, [autoPhase, secondsLeft, short, sheetOpen, topping, autoAdd]);
  const changeQty = (productId: string, q: number) => void setQuantity(productId, q);
  const removeLine = (productId: string) => void remove(productId);
  const minShort = minQuote ? Math.max(0, Math.ceil(minQuote.minOrder - minQuote.subtotal)) : 0;
  // The delivery time at the top of the cart follows the customer's distance: the
  // server's quote carries the days for their band (0 = same day / minutes, 1 =
  // next day, 3 = long distance). A whole basket of 6-day aisles can only be slower.
  const etaDays = Math.max(slowDays, minQuote?.days ?? 0);

  // Prices and stock move while the user is elsewhere, so re-check on entry.
  useEffect(() => {
    if (active) void refresh({ silent: true });
  }, [active, refresh]);

  const confirmClear = () =>
    Alert.alert('Empty your cart?', 'This removes every item from your cart.', [
      { text: 'Keep items', style: 'cancel' },
      { text: 'Empty cart', style: 'destructive', onPress: () => void clear() },
    ]);

  if (cart.itemCount === 0) {
    return (
      <View style={styles.root}>
        <AppHeader title="Your cart" showBack={false} />
        <EmptyState
          icon="cart-outline"
          title="Your cart is empty"
          message="Browse the products and add a few things."
          actionLabel="Start shopping"
          onAction={() => goToTab('home')}
        />
      </View>
    );
  }

  // How far from free delivery: the admin's "free delivery above" for the customer's distance row (from the quote).
  // The old fixed server amount is only a stand-in until the quote arrives.
  const awayFromFree = minQuote ? (minQuote.deliveryFee > 0 ? Math.ceil(minQuote.addForFree) : 0) : cart.freeDeliveryAbove - cart.subtotal;
  const savings = cart.groups.reduce(
    (sum, g) => sum + g.items.reduce((s, i) => s + Math.max(0, i.mrp - i.price) * i.quantity, 0),
    0,
  );

  return (
    <View style={styles.root}>
      <AppHeader
        title="Your cart"
        subtitle={`${cart.itemCount} ${cart.itemCount === 1 ? 'item' : 'items'}`}
        showBack={false}
        actions={[{ icon: 'trash-outline', label: 'Empty cart', onPress: confirmClear }]}
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} colors={[colors.brand]} />}
      >
        {/* The delivery promise is what a customer checks before paying, so it
            leads the page, centred and large rather than tucked in a subtitle.
            It follows the customer's distance, the same as the website and
            checkout: near = minutes, 15-30 km = next day, beyond = a few days. */}
        <View style={styles.eta}>
          <Ionicons name={etaDays > 0 ? 'calendar-outline' : 'flash'} size={ms(17)} color={colors.brand} />
          <Txt variant="h3" tone="brand" numberOfLines={1}>
            {slowDays > 1
              ? `Delivery in ${slowDays} days`
              : minQuote && (minQuote.distanceKm != null || (minQuote.days ?? 0) > 0)
                ? quoteDeliveryText(minQuote)
                : etaDays >= 2
                  ? `Delivery in ${etaDays} days`
                  : etaDays === 1
                    ? 'Next day delivery'
                    : shortDelivery(home)}
          </Txt>
        </View>

        {minQuote?.belowMinPaysFee ? (
          <Banner
            tone="info"
            message={`${currency(minShort)} और जोड़ें तो delivery free। अभी भी order कर सकते हैं - ${currency(minQuote.baseDeliveryFee)} delivery charge लगेगा।\nAdd ${currency(minShort)} more for free delivery, or order now with the ${currency(minQuote.baseDeliveryFee)} delivery fee.`}
            style={styles.topBanner}
          />
        ) : null}

        {!minMet && minQuote ? (
          <Banner
            tone="warning"
            message={`कम से कम ${currency(minQuote.minOrder)} की खरीदारी करें - ${currency(minShort)} का सामान और जोड़ें।\nShop at least ${currency(minQuote.minOrder)} to check out - add ${currency(minShort)} more.`}
            style={styles.topBanner}
          />
        ) : null}

        {slowDays ? (
          <Banner
            tone="info"
            message={`Items in this order are delivered in ${slowDays} days.`}
            style={styles.topBanner}
          />
        ) : null}

        {cart.hasIssues ? (
          <Banner
            tone="warning"
            message="Some items need attention before you can check out. Check the notes below."
            style={styles.topBanner}
          />
        ) : !minQuote ? null : minQuote.deliveryFee > 0 && minQuote.addForFree <= 0 ? (
          // Long distance (past the last row): the per-product delivery charge always applies - never "free".
          <Banner tone="info" message={`इस दूरी पर डिलीवरी चार्ज ${currency(minQuote.deliveryFee)} लगेगा।\nDelivery charge for this distance: ${currency(minQuote.deliveryFee)}.`} style={styles.topBanner} />
        ) : awayFromFree > 0 ? (
          <Banner tone="info" message={`फ्री डिलीवरी के लिए ${currency(awayFromFree)} का सामान और जोड़ें।\nAdd ${currency(awayFromFree)} more to get free delivery.`} style={styles.topBanner} />
        ) : (
          <Banner tone="success" message={'आपके ऑर्डर पर डिलीवरी फ्री है।\nYour order gets free delivery.'} style={styles.topBanner} />
        )}

        {/* One basket: whichever warehouse fills an item stays behind the scenes, and the
            minimum order above is for the whole cart. */}
        <CartItems
          groups={cart.groups}
          onOpenProduct={(item) => navigation.navigate('ProductDetail', { id: item.productId, name: item.name })}
          onChange={changeQty}
          onRemove={removeLine}
        />

        {/* ------------------------------------------------ bill ------- */}
        <View style={styles.bill}>
          <Txt variant="overline" tone="muted" center style={styles.billTitle}>
            Bill summary
          </Txt>

          <BillRow label={`Item total (${cart.itemCount} ${cart.itemCount === 1 ? 'item' : 'items'})`} value={currency(cart.subtotal)} />
          {savings > 0 ? <BillRow label="Discount" value={currency(savings)} highlight /> : null}
          <BillRow label="Handling charge" value={currency(minQuote?.handlingFee ?? 2)} />
          {(() => {
            if (!minQuote) return <BillRow label="Delivery fee" value="…" />;
            const fee = minQuote.deliveryFee;
            const was = fee === 0 && minQuote.baseDeliveryFee > 0 ? currency(minQuote.baseDeliveryFee) : undefined;
            return <BillRow label="Delivery fee" value={fee === 0 ? 'FREE' : currency(fee)} was={was} highlight={fee === 0} />;
          })()}
          {/* Under the delivery charge, in red: how far from free delivery. */}
          {minQuote && minQuote.deliveryFee > 0 && minQuote.addForFree > 0 ? (
            <Txt variant="labelSm" tone="danger" style={styles.freeHint}>
              {`${currency(Math.ceil(minQuote.addForFree))} की और खरीदारी पर डिलीवरी फ्री`}
              {'\n'}Shop for {currency(Math.ceil(minQuote.addForFree))} more to get FREE delivery
            </Txt>
          ) : null}
          {tip > 0 ? <BillRow label="Tip for delivery partner" value={currency(tip)} /> : null}

          <View style={styles.billDivider} />
          <View style={styles.billRow}>
            <Txt variant="h3">To pay</Txt>
            <Txt variant="h2">{minQuote ? currency(minQuote.total + tip) : '…'}</Txt>
          </View>

          {savings > 0 ? (
            <View style={styles.savingsStrip}>
              <Ionicons name="pricetags-outline" size={ms(15)} color={colors.success} />
              <Txt variant="labelSm" tone="success" style={styles.savingsText}>
                You are saving {currency(savings)} on this order
              </Txt>
            </View>
          ) : null}

        </View>

        <View style={styles.bill}>
          <TipPicker />
          <GstBox />
        </View>

        <View style={styles.bill}>
          <Txt variant="label" weight="800" style={{ marginBottom: space.xs }}>
            Cancellation policy
          </Txt>
          <Txt variant="caption" tone="muted">
            Orders cannot be cancelled once packed for delivery. If an item is damaged, missing or the order is very late, you get a refund.{' '}
            <Txt variant="caption" tone="brand" weight="700" onPress={() => void Linking.openURL(`${WEB_URL}/cancellation`)}>
              Read terms and conditions
            </Txt>
          </Txt>
        </View>

        {/* The cart-points rule (admin panel): a top-up product before checkout. */}
        <View onLayout={(e) => { pointsY.current = e.nativeEvent.layout.y; }}>
          <CartPoints
            ready={amountMet}
            keepOpen={autoPhase !== 'none'}
            onSheetOpenChange={setSheetOpen}
            header={autoPhase === 'countdown' && short ? (
              <View style={styles.autoMsg} accessibilityRole="text">
                <View style={styles.autoTimer}>
                  <Ionicons name="time-outline" size={ms(17)} color={colors.brand} />
                  <Txt variant="label" tone="brand" weight="800">0:{String(secondsLeft).padStart(2, '0')}</Txt>
                </View>
                <Txt variant="bodySm">{autoRemovedMessage(lastQty).en}</Txt>
                <Txt variant="bodySm" style={{ marginTop: space.xs }}>{autoRemovedMessage(lastQty).hi}</Txt>
              </View>
            ) : undefined}
          />
        </View>

        <Pressable onPress={() => goToTab('home')} accessibilityRole="button" style={styles.keepShopping} hitSlop={8}>
          <Ionicons name="add-circle-outline" size={ms(17)} color={colors.brand} />
          <Txt variant="label" tone="brand" style={styles.keepShoppingText}>
            Add more items
          </Txt>
        </Pressable>
      </ScrollView>

      {/* ------------------------------------------------ checkout bar -- */}
      {/* A plain View: the tab bar below already keeps clear of the phone's bottom edge, so a
          safe-area inset here only left an empty strip under the button. */}
      <View style={styles.bar}>
        <View style={styles.barInner}>
          <View style={styles.barPrice}>
            <Txt variant="caption" tone="muted">
              Total
            </Txt>
            {/* The same amount as "To pay" above: items + handling + delivery (+ tip). */}
            <Txt variant="h2" numberOfLines={1}>
              {minQuote ? currency(minQuote.total + tip) : '…'}
            </Txt>
          </View>
          <Button
            label={cart.hasIssues ? 'Fix items to continue' : !minMet && minQuote ? `Add ${currency(minShort)} more to continue` : 'Proceed to checkout'}
            iconRight={cart.hasIssues || !minMet ? undefined : 'arrow-forward'}
            size="lg"
            loading={topping}
            disabled={cart.hasIssues || !minMet || topping}
            onPress={() => void proceed()}
            style={styles.barBtn}
          />
        </View>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------ sub-views -- */

function CartItems({
  groups,
  onOpenProduct,
  onChange,
  onRemove,
}: {
  groups: CartGroup[];
  onOpenProduct: (item: CartItem) => void;
  onChange: (productId: string, qty: number) => void;
  onRemove: (productId: string) => void;
}) {
  const items = groups.flatMap((g) => g.items);
  const closed = groups.some((g) => !g.shop.isOpen);
  const subtotal = groups.reduce((s, g) => s + g.subtotal, 0);

  return (
    <View style={styles.group}>
      {closed ? (
        <Banner tone="danger" message="Some items cannot be delivered right now. Remove them, or order once the warehouse reopens." style={styles.groupBanner} />
      ) : null}

      {items.map((item, index) => (
        <View key={item.productId}>
          {index > 0 ? <View style={styles.itemDivider} /> : null}
          <CartLine
            item={item}
            busy={false}
            onPress={() => onOpenProduct(item)}
            onChange={(q) => onChange(item.productId, q)}
            onRemove={() => onRemove(item.productId)}
          />
        </View>
      ))}

      <View style={styles.groupFooter}>
        <Txt variant="bodySm" tone="muted">
          Item total
        </Txt>
        <Txt variant="h4">{currency(subtotal)}</Txt>
      </View>
    </View>
  );
}

function CartLine({
  item,
  busy,
  onPress,
  onChange,
  onRemove,
}: {
  item: CartItem;
  busy: boolean;
  onPress: () => void;
  onChange: (qty: number) => void;
  onRemove: () => void;
}) {
  const issue = item.issue ? ISSUE_TEXT[item.issue] ?? 'Unavailable' : null;

  return (
    <View style={styles.line}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={item.name}>
        <SmartImage uri={item.image} icon={item.icon} style={styles.lineImage} radius={radius.sm} />
      </Pressable>

      <View style={styles.lineBody}>
        <Pressable onPress={onPress} accessibilityRole="button">
          <Txt variant="body" weight="600" numberOfLines={2}>
            {item.name}
          </Txt>
        </Pressable>
        <Txt variant="caption" tone="faint" style={styles.lineUnit}>
          {item.unit}
        </Txt>

        {issue ? (
          <View style={styles.issueRow}>
            <Ionicons name="alert-circle-outline" size={ms(13)} color={colors.danger} />
            <Txt variant="caption" tone="danger" style={styles.issueText}>
              {issue}
              {item.issue === 'insufficient_stock' ? ` · only ${item.stock} left` : ''}
            </Txt>
          </View>
        ) : null}

        <View style={styles.lineFooter}>
          <View style={styles.linePrices}>
            <Txt variant="priceSm">{currency(item.lineTotal)}</Txt>
            {item.mrp > item.price ? (
              <Txt variant="caption" tone="faint" style={styles.lineMrp}>
                {currency(item.mrp * item.quantity)}
              </Txt>
            ) : null}
          </View>

          <Stepper
            value={item.quantity}
            size="sm"
            max={Math.max(1, Math.min(20, item.stock))}
            busy={busy}
            onChange={onChange}
            onRemove={onRemove}
          />
        </View>
      </View>
    </View>
  );
}

function BillRow({ label, value, highlight, was }: { label: string; value: string; highlight?: boolean; was?: string }) {
  return (
    <View style={styles.billRow}>
      <Txt variant="body" tone="muted" style={styles.billLabel} numberOfLines={2}>
        {label}
      </Txt>
      {was ? (
        <Txt variant="label" tone="faint" style={styles.was}>
          {was}
        </Txt>
      ) : null}
      <Txt variant="label" tone={highlight ? 'success' : 'ink'}>
        {value}
      </Txt>
    </View>
  );
}

const styles = themed(({ c, elevation }) => ({
  root: { flex: 1, backgroundColor: c.surfaceSunken },
  content: { paddingBottom: ms(110), paddingTop: space.md },
  eta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    marginHorizontal: gutter,
    marginBottom: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.brandBorder,
    backgroundColor: c.brandSurface,
  },
  topBanner: { marginHorizontal: gutter, marginBottom: space.lg },
  was: { textDecorationLine: 'line-through', marginRight: space.xs },
  freeHint: { marginTop: -space.xs, marginBottom: space.sm },

  group: {
    marginHorizontal: gutter,
    marginBottom: space.lg,
    borderRadius: radius.lg,
    backgroundColor: c.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: 'hidden',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space.md,
    backgroundColor: c.surfaceRaised,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  groupLogo: { width: ms(36), height: ms(36) },
  groupTitles: { flex: 1, marginHorizontal: space.md },
  groupChevron: { marginLeft: space.xs },
  groupBanner: { margin: space.md, marginBottom: 0 },

  line: { flexDirection: 'row', padding: space.md },
  lineImage: { width: ms(64), height: ms(64) },
  lineBody: { flex: 1, marginLeft: space.md },
  lineUnit: { marginTop: ms(1) },
  issueRow: { flexDirection: 'row', alignItems: 'center', marginTop: space.xs },
  issueText: { flex: 1, marginLeft: space.xxs },
  lineFooter: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space.sm },
  linePrices: { flexShrink: 1, marginRight: space.sm },
  lineMrp: { textDecorationLine: 'line-through', marginTop: ms(1) },
  itemDivider: { height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginLeft: ms(88) },

  groupFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    backgroundColor: c.surfaceRaised,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },

  // PDF8: the timer message over the points products - calm brand colours, never red.
  autoMsg: { marginBottom: space.sm, padding: space.sm, borderRadius: radius.sm, borderWidth: 1, borderColor: c.brandBorder, backgroundColor: c.brandSurface },
  autoTimer: { flexDirection: 'row', alignItems: 'center', gap: ms(6), marginBottom: space.xs },
  billWarn: { flexDirection: 'row', alignItems: 'center', gap: ms(6), marginTop: space.sm, padding: space.sm, borderRadius: radius.sm, borderWidth: 1, borderColor: c.danger, backgroundColor: c.dangerSurface },
  bill: {
    marginHorizontal: gutter,
    marginTop: space.sm,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: c.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  billTitle: { marginBottom: space.md },
  billRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.xs },
  billLabel: { flex: 1, marginRight: space.md },
  billDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.border,
    marginVertical: space.md,
  },
  savingsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.md,
    padding: space.sm,
    borderRadius: radius.sm,
    backgroundColor: c.successSurface,
  },
  savingsText: { flex: 1, marginLeft: space.xs },

  keepShopping: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: space.xl },
  keepShoppingText: { marginLeft: space.xs },

  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: c.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    ...elevation.lg,
  },
  barInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: gutter, paddingVertical: space.md },
  barPrice: { flexShrink: 1, marginRight: space.md },
  barBtn: { flex: 1 },}));
