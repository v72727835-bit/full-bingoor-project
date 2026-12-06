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
 * Tab host. All five tabs stay mounted and inactive ones are hidden, so scroll
 * position and loaded data survive tab switches.
 */
// memoised so a tab switch only re-renders the two screens whose `active` changed
const HomeTab = React.memo(HomeScreen);
const FestivalTab = React.memo(FestivalScreen);
const BrowseTab = React.memo(BrowseScreen);
const CartTab = React.memo(CartScreen);
const OrdersTab = React.memo(OrdersScreen);
const ProfileTab = React.memo(ProfileScreen);

export function MainTabs() {
  const { active: selected, goToTab } = useTabs();
  // highlight the tab immediately; the screen swap is a transition React can interrupt
  const active = useDeferredValue(selected);
  const cart = useCartSummary();
  const [barHeight, setBarHeight] = useState(0);
  const { data: settings } = usePublicSettingsQuery();
  const festival = settings?.festival.enabled ? settings.festival.name : null;
  // No pinned address yet: use where the phone is, so the right shops show up.
  useAutoLocation();
  // preload the festival tab so the first tap has content
  const prefetchFestival = catalogApi.usePrefetch('festival');
  const area = useDeliveryPointKey();
  useEffect(() => {
    if (festival) prefetchFestival(area);
  }, [festival, area, prefetchFestival]);

  // festival tab takes slot 2 when enabled and Orders drops off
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
      {/* positioned against the screen: Android doesn't deliver taps to children
          drawn outside their parent */}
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
      {/* hidden tabs keep state but update when idle, so a + on Home doesn't
          re-render Cart and Account in the same frame */}
      <Activity mode={visible ? 'visible' : 'hidden'}>{children}</Activity>
    </View>
  );
}

const styles = themed(({ c }) => ({
  root: { flex: 1, backgroundColor: c.surfaceSunken },
  // not display:none, on the new architecture that unmounts the native views
  // and Home got rebuilt on every return. Moved off screen instead.
  hidden: { opacity: 0, transform: [{ translateX: -100000 }] },}));
