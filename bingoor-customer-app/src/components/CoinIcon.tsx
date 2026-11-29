import React from 'react';
import { Text, View } from 'react-native';
import { ms } from '../theme';

/** A small gold coin, drawn with plain views so it needs no image and looks the same on every phone. */
export function CoinIcon({ size = 22 }: { size?: number }) {
  const s = ms(size);
  return (
    <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: '#FFC83D', borderWidth: Math.max(1.5, s / 11), borderColor: '#D98E04', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: s * 0.66, height: s * 0.66, borderRadius: s / 3, borderWidth: 1, borderColor: '#E9A71C', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: s * 0.4, lineHeight: s * 0.5, fontWeight: '900', color: '#A56A00' }}>★</Text>
      </View>
    </View>
  );
}
