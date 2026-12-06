import React from 'react';
import { StyleProp, StyleSheet, Text as RNText, TextProps, TextStyle } from 'react-native';
import { MAX_FONT_SCALE, TypeVariant, font, type as typeScale, useTheme } from '../theme';

type Tone = 'ink' | 'body' | 'muted' | 'faint' | 'brand' | 'onBrand' | 'onHeader' | 'success' | 'danger' | 'warning' | 'save' | 'gold';

export interface TxtProps extends TextProps {
  variant?: TypeVariant;
  tone?: Tone;
  center?: boolean;
  weight?: TextStyle['fontWeight'];
  style?: StyleProp<TextStyle>;
}

/**
 * All app text goes through here: `maxFontSizeMultiplier` caps OS scaling and
 * tones resolve against the active palette.
 */
export function Txt({ variant = 'body', tone = 'ink', center, weight, style, ...rest }: TxtProps) {
  const { c } = useTheme();
  const toneColor: Record<Tone, string> = {
    ink: c.ink,
    body: c.inkBody,
    muted: c.inkMuted,
    faint: c.inkFaint,
    brand: c.brandText,
    onBrand: c.onBrand,
    onHeader: c.onHeader,
    success: c.success,
    danger: c.danger,
    warning: c.warning,
    save: c.save,
    gold: c.gold,
  };
  // resolve the final weight, then map it to the font file (see `font()`)
  const flat = StyleSheet.flatten([
    typeScale[variant],
    { color: toneColor[tone] },
    center && { textAlign: 'center' as const },
    weight ? { fontWeight: weight } : null,
    style,
  ]) as TextStyle;

  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...rest} style={[flat, font(flat.fontWeight)]} />;
}
