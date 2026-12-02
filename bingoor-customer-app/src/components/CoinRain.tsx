import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { ms, radius, space } from '../theme';
import { Txt } from '../ui/Text';
import { CoinIcon } from './CoinIcon';

const COINS = 30;

/**
 * Gold coins pour down over the whole screen and a message pops up in the middle
 * ("Congratulation you generated 50 coins"). Tap anywhere, or wait, to close.
 */
export function CoinRain({ visible, coins, onClose, message }: { visible: boolean; coins: number; onClose: () => void; message?: string }) {
  const { width, height } = useWindowDimensions();
  const pieces = useMemo(
    () =>
      Array.from({ length: COINS }, () => ({
        x: Math.random() * Math.max(1, width - 44),
        size: 22 + Math.round(Math.random() * 20),
        delay: Math.round(Math.random() * 1100),
        duration: 1700 + Math.round(Math.random() * 1500),
        spin: Math.random() > 0.5 ? 1 : -1,
      })),
    // a fresh shower every time it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible, width],
  );
  const fall = useRef(pieces.map(() => new Animated.Value(0))).current;
  const pop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    fall.forEach((v) => v.setValue(0));
    pop.setValue(0);
    const run = Animated.parallel([
      ...pieces.map((p, i) => Animated.timing(fall[i % fall.length], { toValue: 1, delay: p.delay, duration: p.duration, easing: Easing.in(Easing.quad), useNativeDriver: true })),
      Animated.sequence([Animated.delay(250), Animated.spring(pop, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true })]),
    ]);
    run.start();
    const timer = setTimeout(onClose, 4200);
    return () => {
      run.stop();
      clearTimeout(timer);
    };
  }, [visible, pieces, fall, pop, onClose]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        {pieces.map((p, i) => {
          const v = fall[i % fall.length];
          return (
            <Animated.View
              key={i}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: p.x,
                top: 0,
                transform: [
                  { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-70, height + 70] }) },
                  { perspective: 600 },
                  { rotateY: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin * 900}deg`] }) },
                ],
              }}
            >
              <CoinIcon size={p.size} />
            </Animated.View>
          );
        })}
        <View style={styles.center} pointerEvents="none">
          <Animated.View style={[styles.card, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}>
            <CoinIcon size={46} />
            <Txt variant="h2" center style={styles.msg}>
              {message ?? `Congratulation you generated ${coins} coins`}
            </Txt>
          </Animated.View>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: { backgroundColor: '#FFFFFF', borderRadius: radius.lg, paddingVertical: ms(22), paddingHorizontal: ms(24), alignItems: 'center', maxWidth: 340, gap: space.sm },
  msg: { color: '#1B1B1B', marginTop: space.sm },
});
