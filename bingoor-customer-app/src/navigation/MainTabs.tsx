import React, { Activity, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CartDock } from '../components/CartDock';
import { OrderProgressPopup } from '../components/OrderProgressPopup';
import { useCartSummary } from '../context/CartContext';
import { BrowseScreen } from '../screens/BrowseScreen';
import { CartScreen } from '../screens/CartScreen';
import { FestivalScreen } from '../screens/FestivalScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { OrdersScreen } from '../screens/OrdersScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { catalogApi, usePublicSettingsQuery } from '../store/catalogApi';
import { useDeliveryPointKey } from '../store/deliveryPoint';
import { themed } from '../theme';
import { TabBar, TabDef } from './TabBar';
import { useAutoLocation } from '../utils/useAutoLocation';
import { useTabs } from './TabsContext';

/**
 * Tab host.
 *
 * All five tabs stay mounted and inactive ones are hidden rather than
 * unmounted, so scroll position and loaded lists survive a tab switch - the
 * difference between an app that feels instant and one that reloads constantly.
 */
// A tab switch changes MainTabs' state; memoising each screen means only the two whose
// `active` flag changed re-render, instead of all five (Home is by far the heaviest).
const HomeTab = React.memo(HomeScreen);
const FestivalTab = React.memo(FestivalScreen);
const BrowseTab = React.memo(BrowseScreen);
const CartTab = React.memo(CartScreen);
const OrdersTab = React.memo(OrdersScreen);
const ProfileTab = React.memo(ProfileScreen);

export function MainTabs() {
  const { active: selected, goToTab } = useTabs();
  // The bar lights up the tapped tab at once; the screens swap right after, in a
  // render React may interrupt, so a tap never waits for the heavy screen.
  const active = useDeferredValue(selected);
  const cart = useCartSummary();
  const [barHeight, setBarHeight] = useState(0);
  const { data: settings } = usePublicSettingsQuery();
  const festival = settings?.festival.enabled ? settings.festival.name : null;
  // No pinned address yet: use where the phone is, so the right shops show up.
  useAutoLocation();
  // Warm the festival tab as soon as it exists, so its first tap shows content instead of loading.
  const prefetchFestival = catalogApi.usePrefetch('festival');
  const area = useDeliveryPointKey();
  useEffect(() => {
    if (festival) prefetchFestival(area);
  }, [festival, area, prefetchFestival]);

  // The festival tab takes the second slot while the admin has it switched on,
  // and Orders steps aside rather than crowding a sixth tab onto the bar.
  const tabs = useMemo<TabDef[]>(
    () => [
      { name: 'home', label: 'Home', icon: 'home-outline', iconActive: 'home' },
      ...(festival
        ? [{ name: 'festival' as const, label: festival, icon: 'gift-outline', iconActive: 'gift' }]
        : []),
      { name: 'browse', label: 'Categories', icon: 'grid-outline', iconActive: 'grid' },
      { name: 'cart', label: 'Cart', icon: 'cart-outline', iconActive: 'cart', badge: cart.itemCount },
      ...(festival ? [] : [{ name: 'orders' as const, label: 'Orders', icon: 'receipt-outline', iconActive: 'receipt' }]),
      { name: 'profile', label: 'Account', icon: 'person-outline', iconActive: 'person' },
    ],
    [cart.itemCount, festival],
  );

  return (
    <>
      <View style={styles.root}>
        <Pane visible={active === 'home'}>
          <HomeTab active={active === 'home'} />
        </Pane>
        <Pane visible={active === 'festival'}>
          <FestivalTab active={active === 'festival'} />
        </Pane>
        <Pane visible={active === 'browse'}>
          <BrowseTab active={active === 'browse'} />
        </Pane>
        <Pane visible={active === 'cart'}>
          <CartTab active={active === 'cart'} />
        </Pane>
        <Pane visible={active === 'orders'}>
          <OrdersTab active={active === 'orders'} />
        </Pane>
        <Pane visible={active === 'profile'}>
          <ProfileTab active={active === 'profile'} />
        </Pane>
      </View>
      <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}>
        <OrderProgressPopup hidden={active !== 'home' && active !== 'browse' && active !== 'festival'} />
        <TabBar tabs={tabs} active={selected} onSelect={goToTab} />
      </View>
      {/* Positioned against the whole screen rather than hung off the tab bar:
          Android does not deliver taps to a child drawn outside its parent. */}
      <CartDock bottom={barHeight} hidden={active === 'cart'} onPress={() => goToTab('cart')} />
    </>
  );
}

function Pane({ visible, children }: { visible: boolean; children: React.ReactNode }) {
  return (
    <View
      style={[StyleSheet.absoluteFill, !visible && styles.hidden]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      {/* A hidden tab keeps its state but its updates wait until the phone is idle: a + / ADD on the Home
          tab no longer re-renders the (heavy) Cart and Account tabs behind it in the same frame. */}
      <Activity mode={visible ? 'visible' : 'hidden'}>{children}</Activity>
    </View>
  );
}

const styles = themed(({ c }) => ({
  root: { flex: 1, backgroundColor: c.surfaceSunken },
  // Not display:none - on the new architecture that unmounts the native views, so
  // every return to Home rebuilt hundreds of views. Moved off screen they stay ready.
  hidden: { opacity: 0, transform: [{ translateX: -100000 }] },}));
