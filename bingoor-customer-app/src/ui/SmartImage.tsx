import React, { useState } from 'react';
import { Image, ImageStyle, StyleProp, View } from 'react-native';
import { radius, useStyles } from '../theme';
import { illustrationSource } from './Illustration';

/**
 * Product/shop images. Bundled artwork first, network image on top when it
 * loads, so there's always something on screen and dead URLs don't leave a gap.
 */
/**
 * Uploads get a 480px copy at upload time; lists request `?w=480` (~25 KB each).
 * Photos without one return the original.
 */
export const smallPhoto = (uri: string): string =>
  /\/uploads\/products\/[^/?#]+\.(jpe?g|png|webp)$/i.test(uri) ? `${uri}?w=480` : uri;

export function SmartImage({
  uri,
  icon,
  size,
  style,
  radius: r = radius.md,
  contain,
  artScale = 0.6,
  full,
}: {
  uri?: string | null;
  icon?: string | null;
  size?: number;
  style?: StyleProp<ImageStyle>;
  radius?: number;
  contain?: boolean;
  /** How much of the box the artwork fills, as a fraction. */
  artScale?: number;
  /** Load the full-size photo (product gallery, shop banners) instead of the card-sized copy. */
  full?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const s = useStyles(({ c }) => ({
    box: { backgroundColor: c.surfaceSunken, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  }));

  const dims = size ? { width: size, height: size } : undefined;
  const showPhoto = !!uri && !failed;

  return (
    <View style={[s.box, { borderRadius: r }, dims, style as never]}>
      {showPhoto ? (
        <Image
          source={{ uri: full ? (uri as string) : smallPhoto(uri as string) }}
          style={{ width: '100%', height: '100%' }}
          resizeMode={contain ? 'contain' : 'cover'}
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Image
          source={illustrationSource(icon)}
          style={{ width: `${Math.round(artScale * 100)}%`, height: `${Math.round(artScale * 100)}%` }}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      )}
    </View>
  );
}
