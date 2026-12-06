import React, { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useCart } from '../context/CartContext';
import { fetchPointsProducts } from '../api/catalog';
import type { AppNav } from '../navigation/types';
import type { CartView, ProductSummary } from '../types';
import { ProductCard } from './ProductCard';
import { Sheet } from '../ui/Sheet';
import { ActivityIndicator } from 'react-native';
import { currency, gutter, ms, radius, space, themed } from '../theme';
import { Stepper } from '../ui/Stepper';
import { SmartImage } from '../ui/SmartImage';
import { Txt } from '../ui/Text';
import { tapAdd } from '../utils/haptics';

type Suggestion = NonNullable<CartView['points']>['suggestions'][number];

/**
 * A points product as a card product, so ADD shows in the cart at once (like a product card's ADD) instead
 * of waiting for the server. It joins the basket's own warehouse group.
 */
export function suggestionAsProduct(sg: Suggestion, cart: CartView): ProductSummary {
  const g = cart.groups[0]?.shop;
  return {
    _id: sg.productId, name: sg.name, slug: sg.slug, images: sg.image ? [sg.image] : [], icon: sg.icon,
    price: sg.price, mrp: sg.mrp ?? sg.price, unit: sg.unit ?? '', stock: 20, rating: 0, ratingCount: 0,
    ...(g ? { shop: { _id: g.id, name: g.name, slug: g.slug, isOpen: g.isOpen } } : {}),
  } as ProductSummary;
}

/**
 * #35 / point 15: the hidden cart-points rule in the app, in the client's order: nothing is added while the
 * customer shops. Only once their own shopping reaches the minimum for their distance (`ready`) and the points
 * are still short do these rows of points products show. If they press Proceed without picking one, the cart
 * screen adds one for them then. The rows (up to three) slide sideways and follow the admin's sort code.
 */
export function CartPoints({ ready = true, keepOpen = false, header, onSheetOpenChange }: {
  ready?: boolean;
  /** PDF8: keep the products on screen after the points product was added for the customer (points met). */
  keepOpen?: boolean;
  /** Shown above the products (the timer message after the added product was taken out). */
  header?: React.ReactNode;
  onSheetOpenChange?: (open: boolean) => void;
}) {
  const { cart, add, setQuantity, quantityOf } = useCart();
  const pts = cart.points;
  const nav = useNavigation<AppNav>();
  const { width } = useWindowDimensions();
  const [allOpen, setAllOpen] = useState(false);
  useEffect(() => {
    onSheetOpenChange?.(allOpen);
  }, [allOpen, onSheetOpenChange]);
  // The last products offered: once the points are met the server sends none, but the rows stay on screen.
  const [lastList, setLastList] = useState(pts?.suggestions ?? []);
  useEffect(() => {
    if (pts?.suggestions?.length) setLastList(pts.suggestions);
  }, [pts?.suggestions]);
  const [allItems, setAllItems] = useState<ProductSummary[] | null>(null);
  const [allError, setAllError] = useState('');
  useEffect(() => {
    if (!allOpen || allItems) return;
    let live = true;
    setAllError('');
    fetchPointsProducts()
      .then(list => {
        if (live) setAllItems(list);
      })
      .catch(() => {
        if (live) {
          setAllItems([]);
          setAllError('Could not load products. Pull to retry.');
        }
      });
    return () => {
      live = false;
    };
  }, [allOpen, allItems]);
  const sheetCardWidth = Math.floor(
    (Math.min(width, 520) - gutter * 2 - space.md) / 2,
  );

  // The "see all" sheet stays open even after a product is added (it is closed only with its cross).
  const sheetEl = (
    <Sheet
      visible={allOpen}
      onClose={() => setAllOpen(false)}
      title="Add more to your order"
    >
      {!allItems ? (
        <View style={styles.sheetLoading}>
          <ActivityIndicator />
        </View>
      ) : allItems.length === 0 ? (
        <Txt variant="body" tone="muted" center style={styles.sheetEmpty}>
          {allError || 'No products to show right now.'}
        </Txt>
      ) : (
        <View style={styles.sheetGrid}>
          {allItems.map(item => (
            <ProductCard
              key={item._id}
              product={item}
              width={sheetCardWidth}
              onPress={() => {
                setAllOpen(false);
                nav.navigate('ProductDetail', {
                  id: item._id,
                  name: item.name,
                });
              }}
            />
          ))}
        </View>
      )}
    </Sheet>
  );

  if (!ready || !pts?.enabled || (pts.met && !keepOpen) || lastList.length === 0)
    return (
      <>
        {null}
        {sheetEl}
      </>
    );

  const list = pts.suggestions.length ? pts.suggestions : lastList;
  const count = list.length > 16 ? 3 : list.length > 8 ? 2 : 1;
  const size = Math.ceil(list.length / count);
  const rows = Array.from({ length: count }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  ).filter(r => r.length);

  return (
    <>
      <View style={styles.box}>
        {header ?? (pts.met ? null : (
          <Txt variant="label" style={styles.note}>
            Add any one product from below, or press Proceed and we add one for you
          </Txt>
        ))}
        {rows.map((row, r) => (
          <ScrollView
            key={r}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {row.map(sg => (
              <View key={sg.productId} style={styles.card}>
                <SmartImage
                  uri={sg.image ?? undefined}
                  icon={sg.icon}
                  style={styles.art}
                  radius={radius.sm}
                />
                <Txt variant="bodySm" numberOfLines={2} style={styles.name}>
                  {sg.name}
                </Txt>
                {sg.unit ? (
                  <Txt variant="caption" tone="muted">
                    {sg.unit}
                  </Txt>
                ) : null}
                <Txt variant="label">{currency(sg.price)}</Txt>
                {/* PDF: ADD looked dead - the product went into the cart list far above while the card still said
                    ADD. Once it is in the cart the card shows its quantity with - / +, like a product card. */}
                {quantityOf(sg.productId) > 0 ? (
                  <Stepper
                    value={quantityOf(sg.productId)}
                    size="sm"
                    style={styles.stepper}
                    onChange={(q) => void setQuantity(sg.productId, q)}
                    onRemove={() => void setQuantity(sg.productId, 0)}
                  />
                ) : (
                  <Pressable
                    onPress={() => { tapAdd(); void add(sg.productId, 1, sg.name, suggestionAsProduct(sg, cart)); }}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${sg.name}`}
                    hitSlop={8}
                    style={styles.add}
                  >
                    <Txt variant="label" tone="brand">
                      ADD
                    </Txt>
                  </Pressable>
                )}
              </View>
            ))}
          </ScrollView>
        ))}

        <Pressable
          onPress={() => setAllOpen(true)}
          accessibilityRole="button"
          style={styles.seeAll}
        >
          <Txt variant="label" tone="brand">
            See all products
          </Txt>
        </Pressable>
      </View>
      {sheetEl}
    </>
  );
}

const styles = themed(({ c }) => ({
  box: {
    marginHorizontal: gutter,
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: c.surface,
  },
  note: { marginBottom: space.sm },
  warn: {
    marginBottom: space.sm,
    padding: space.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.danger,
    backgroundColor: c.dangerSurface,
  },
  row: { gap: space.sm, paddingBottom: space.sm },
  card: {
    width: ms(120),
    padding: space.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.border,
    gap: 2,
  },
  art: { width: '100%', height: ms(84) },
  name: { minHeight: ms(34) },
  stepper: { marginTop: space.xs, alignSelf: 'stretch', justifyContent: 'space-between' },
  add: {
    marginTop: space.xs,
    paddingVertical: ms(5),
    alignItems: 'center',
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: c.brand,
  },
  seeAll: {
    alignSelf: 'flex-start',
    marginTop: space.xs,
    paddingVertical: ms(6),
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.brandBorder,
    backgroundColor: c.brandSurface,
  },
  sheetLoading: { paddingVertical: ms(40), alignItems: 'center' },
  sheetEmpty: { paddingVertical: ms(30) },
  sheetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
    justifyContent: 'space-between',
  },
}));
