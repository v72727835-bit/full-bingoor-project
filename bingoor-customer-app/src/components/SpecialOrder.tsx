import Icon from '@react-native-vector-icons/ionicons/static';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Linking, Pressable, StyleSheet, View } from 'react-native';
import { usePublicSettingsQuery } from '../store/catalogApi';
import { ms, space, themed } from '../theme';
import { Txt } from '../ui/Text';
import { telLink, whatsappLink } from '../utils/specialOrder';

const RED = '#D92D20';
const WA_GREEN = '#25D366';

const open = (url: string | null) => {
  if (url) Linking.openURL(url).catch(() => undefined);
};

/**
 * "For Special order call at …" and "For Special order send WhatsApp message".
 * Shown only while the admin has them switched on. `large` is the Account page size.
 */
export function SpecialOrderLines({ large }: { large?: boolean }) {
  const { data } = usePublicSettingsQuery();
  const so = data?.specialOrder;
  if (!so) return null;
  const tel = telLink(so.callNumber);
  const wa = whatsappLink(so.whatsappNumber);
  if (!tel && !wa) return null;
  const variant = large ? 'h4' : 'label';
  return (
    <View style={styles.lines} testID="special-order-lines">
      {tel ? (
        <Pressable onPress={() => open(tel)} accessibilityRole="link" accessibilityLabel={`Call ${so.callNumber} for a special order`} style={styles.line}>
          <Icon name="call" size={ms(large ? 18 : 16)} color={RED} />
          <Txt variant={variant} center style={styles.lineText}>
            <Txt variant={variant} style={{ color: RED }}>
              {'For Special Order Call at '}
            </Txt>
            <Txt variant={variant} weight="800">
              {so.callNumber}
            </Txt>
          </Txt>
        </Pressable>
      ) : null}
      {/* "Thoda or space": extra room between the two lines. */}
      {tel && wa ? <View style={styles.gap} /> : null}
      {wa ? (
        <Pressable onPress={() => open(wa)} accessibilityRole="link" accessibilityLabel="Send a WhatsApp message for a special order" style={styles.line}>
          <Txt variant={variant} center style={styles.lineText}>
            For Special order Send WhatsApp message
          </Txt>
          <View style={[styles.waDot, large && styles.waDotLg]}>
            <Icon name="logo-whatsapp" size={ms(large ? 20 : 18)} color="#FFFFFF" />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Once the customer taps ✕ the tab stays parked for the rest of this app session. */
let parkedForGood = false;
const HOLD_MS = 1000;
const ARROW_W = ms(30);

/**
 * Right-edge tab on category and product pages in the admin's chosen
 * categories: slides out, goes back after a second leaving only the arrow,
 * and slides out again every `intervalSeconds`. Arrow toggles; ✕ parks it.
 */
export function SpecialSlide({ categoryKeys, top }: { categoryKeys: (string | null | undefined)[]; top?: number }) {
  const { data } = usePublicSettingsQuery();
  const slide = data?.specialSlide;
  const keys = categoryKeys.filter((k): k is string => !!k);
  const active =
    !!slide && keys.some((k) => slide.categoryIds.includes(k) || (slide.categorySlugs ?? []).includes(k));
  const [panelW, setPanelW] = useState(Dimensions.get('window').width * 0.8);
  const x = useRef(new Animated.Value(1)).current; // 1 = parked, 0 = out
  const [isOpen, setIsOpen] = useState(false);
  const pinned = useRef(false);

  const animate = (out: boolean) => {
    setIsOpen(out);
    Animated.timing(x, { toValue: out ? 0 : 1, duration: 350, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  };

  const keyStr = keys.join(',');
  useEffect(() => {
    if (!active || !slide) return;
    let hide: ReturnType<typeof setTimeout> | undefined;
    const peek = () => {
      if (pinned.current || parkedForGood) return;
      animate(true);
      clearTimeout(hide);
      hide = setTimeout(() => {
        if (!pinned.current) animate(false);
      }, 350 + HOLD_MS);
    };
    const first = setTimeout(peek, 600);
    const every = setInterval(peek, Math.max(5, slide.intervalSeconds) * 1000);
    return () => {
      clearTimeout(first);
      clearTimeout(hide);
      clearInterval(every);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, slide, keyStr]);

  if (!active || !slide) return null;
  const tel = telLink(slide.callNumber);
  const wa = whatsappLink(slide.whatsappNumber);
  const translateX = x.interpolate({ inputRange: [0, 1], outputRange: [0, panelW] });

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.dock, { top: top ?? Dimensions.get('window').height * 0.42, transform: [{ translateX }] }]}
      testID="special-slide"
    >
      <Pressable
        onPress={() => {
          pinned.current = !isOpen;
          animate(!isOpen);
        }}
        accessibilityRole="button"
        accessibilityLabel={isOpen ? 'Hide special order message' : 'Show special order message'}
        style={styles.arrow}
        testID="special-slide-arrow"
      >
        <Icon name={isOpen ? 'chevron-forward' : 'chevron-back'} size={ms(18)} color="#FFFFFF" />
      </Pressable>
      <View style={styles.panel} onLayout={(e) => setPanelW(e.nativeEvent.layout.width)}>
        <Pressable onPress={() => open(tel)} style={styles.panelText} disabled={!tel}>
          <Txt variant="label">
            {slide.message}{' '}
            {slide.callNumber ? (
              <Txt variant="label" weight="800" style={{ color: RED }}>
                {slide.callNumber}
              </Txt>
            ) : null}
          </Txt>
        </Pressable>
        {wa ? (
          <Pressable onPress={() => open(wa)} accessibilityRole="link" accessibilityLabel="Send a WhatsApp message for a special order" style={styles.waDot}>
            <Icon name="logo-whatsapp" size={ms(18)} color="#FFFFFF" />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => {
            parkedForGood = true;
            pinned.current = false;
            animate(false);
          }}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          style={styles.close}
          testID="special-slide-close"
        >
          <Icon name="close" size={ms(16)} color="#333333" />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = themed(({ c }) => ({
  lines: { alignItems: 'center', paddingHorizontal: space.lg },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ms(8), paddingVertical: space.xs },
  lineText: { flexShrink: 1 },
  gap: { height: space.xxl },
  waDot: { width: ms(32), height: ms(32), borderRadius: ms(16), backgroundColor: WA_GREEN, alignItems: 'center', justifyContent: 'center' },
  waDotLg: { width: ms(36), height: ms(36), borderRadius: ms(18) },
  dock: { position: 'absolute', right: 0, flexDirection: 'row', alignItems: 'center', zIndex: 50, elevation: 12 },
  arrow: {
    width: ARROW_W,
    height: ms(44),
    borderTopLeftRadius: ms(10),
    borderBottomLeftRadius: ms(10),
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    maxWidth: Dimensions.get('window').width - ARROW_W - ms(16),
    paddingVertical: ms(10),
    paddingLeft: ms(14),
    paddingRight: ms(10),
    backgroundColor: c.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  panelText: { flexShrink: 1 },
  close: { width: ms(28), height: ms(28), borderRadius: ms(14), backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' },
}));
