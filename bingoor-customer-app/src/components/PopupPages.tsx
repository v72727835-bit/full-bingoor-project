import Icon from '@react-native-vector-icons/ionicons/static';
import { useNavigation } from '@react-navigation/native';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Pressable, View, useWindowDimensions } from 'react-native';
import { usePublicSettingsQuery } from '../store/catalogApi';
import type { AppNav } from '../navigation/types';
import { hitSlop, ms, radius, themed } from '../theme';

/**
 * Full-screen promo pages from admin. One shows every `intervalSeconds`
 * (default 3.5 min), rotating. Toggled in the admin panel.
 */
export function PopupPages() {
  const { data: settings } = usePublicSettingsQuery();
  const nav = useNavigation<AppNav>();
  const { width, height } = useWindowDimensions();
  const popup = settings?.popup;
  const pages = (popup?.enabled ? popup.pages : [])?.filter((p) => p.image) ?? [];

  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!pages.length) {
      setVisible(false);
      return;
    }
    const every = Math.max(15, popup?.intervalSeconds ?? 210) * 1000;
    const schedule = () => {
      timer.current = setTimeout(() => setVisible(true), every);
    };
    schedule();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // Re-arm when the page set or the interval changes.
  }, [pages.length, popup?.intervalSeconds]);

  const close = () => {
    setVisible(false);
    setIndex((i) => (pages.length ? (i + 1) % pages.length : 0));
    if (timer.current) clearTimeout(timer.current);
    const every = Math.max(15, popup?.intervalSeconds ?? 210) * 1000;
    timer.current = setTimeout(() => setVisible(true), every);
  };

  if (!visible || !pages.length) return null;
  const page = pages[Math.min(index, pages.length - 1)];

  const open = () => {
    const link = page.link;
    if (!link) return;
    close();
    if (/^https?:\/\//i.test(link)) {
      void Linking.openURL(link).catch(() => undefined);
    } else if (link.startsWith('/categories/')) {
      nav.navigate('CategoryBrowse', { slug: link.replace('/categories/', ''), name: 'Offers' });
    }
  };

  // fixed 3:4 frame for all promos, cross on the frame's corner
  const frameW = Math.min(width - ms(48), 400, (height * 0.78 * 3) / 4);
  const frameH = (frameW * 4) / 3;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={{ width: frameW, height: frameH }}>
          <Pressable style={styles.fill} onPress={open} accessibilityRole="imagebutton" accessibilityLabel="Promotion">
            <Image source={{ uri: page.image }} style={{ width: frameW, height: frameH, borderRadius: radius.lg, backgroundColor: '#111' }} resizeMode="cover" />
          </Pressable>
          <Pressable onPress={close} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
            <Icon name="close" size={ms(28)} color="#fff" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = themed(() => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.82)', alignItems: 'center', justifyContent: 'center' },
  fill: { alignItems: 'center', justifyContent: 'center' },
  // bigger cross above the image's top edge so it doesn't cover the promo
  close: {
    position: 'absolute',
    top: -ms(56),
    right: 0,
    width: ms(46),
    height: ms(46),
    borderRadius: ms(23),
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
