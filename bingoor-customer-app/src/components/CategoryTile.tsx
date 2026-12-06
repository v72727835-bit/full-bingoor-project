import React from 'react';
import { Image, Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import { ms, radius, space, themed, useTheme } from '../theme';
import { Category } from '../types';
import { Illustration } from '../ui/Illustration';
import { Txt } from '../ui/Text';
import { useLocalName } from '../store/language';
import { smallPhoto } from '../ui/SmartImage';

/**
 * Uploaded photo fills the tile; otherwise bundled art centred on the tint.
 * Parent must clip (`overflow: 'hidden'`) and set the radius.
 */
export function CategoryArt({ category, size }: { category: Pick<Category, 'icon' | 'image'>; size: number }) {
  const [failed, setFailed] = React.useState(false);
  if (category.image && !failed) {
    return (
      <Image
        source={{ uri: smallPhoto(category.image) }}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        onError={() => setFailed(true)}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return <Illustration name={category.icon} size={size} />;
}

/** Coloured square with the aisle art, label below it so long names don't overlap the art. */
export function CategoryTile({
  category,
  width,
  onPress,
  style,
}: {
  category: Category;
  width: number;
  onPress: () => void;
  style?: ViewStyle;
}) {
  const { tint } = useTheme();
  const localName = useLocalName();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={category.name}
      style={({ pressed }) => [{ width }, pressed && styles.pressed, style]}
    >
      <View
        style={[
          styles.tile,
          { height: Math.round(width * 0.96), backgroundColor: tint(category.tint) },
        ]}
      >
        <CategoryArt category={category} size={width * 0.5} />
      </View>
      <Txt variant="caption" tone="ink" weight="800" center numberOfLines={2} style={styles.label}>
        {localName(category)}
      </Txt>
    </Pressable>
  );
}

/** The round version used in the quick-access rail at the top of the feed. */
export function CategoryCircle({
  category,
  size,
  onPress,
}: {
  category: Category;
  size: number;
  onPress: () => void;
}) {
  const { tint } = useTheme();
  const localName = useLocalName();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={category.name}
      style={({ pressed }) => [{ width: size }, pressed && styles.pressed]}
    >
      <View style={[styles.circle, { width: size, height: size, backgroundColor: tint(category.tint) }]}>
        <CategoryArt category={category} size={size * 0.52} />
      </View>
      <Txt variant="caption" tone="body" weight="800" center numberOfLines={2} style={styles.label}>
        {localName(category)}
      </Txt>
    </Pressable>
  );
}

const styles = themed(({ c }) => ({
  pressed: { opacity: 0.65 },
  tile: {
    width: '100%',
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: 'hidden',
  },
  circle: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: 'hidden',
  },
  label: { marginTop: space.xs, minHeight: ms(30) },
}));
