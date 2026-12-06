import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Appearance, Dimensions, PixelRatio, Platform, StyleSheet, TextStyle, ViewStyle } from 'react-native';
import { Palette, dark, light, sectionTint } from './palette';

export type { Palette };
export { sectionTint };

/* ============================================================================
 * Design tokens: colour, type, space, radius, elevation.
 * Screens shouldn't hard-code hex values or magic numbers.
 * ========================================================================== */

/* ------------------------------------------------------------- responsive --
 * Sizes are designed for a 390pt-wide phone and scaled from there, clamped
 * so small phones and tablets stay sane.
 */
const BASE_WIDTH = 390;
const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const shortEdge = Math.min(SCREEN_W, SCREEN_H);

const rawScale = shortEdge / BASE_WIDTH;
/** Layout scale - clamped so tiny phones and tablets both stay sane. */
export const scale = Math.min(Math.max(rawScale, 0.88), 1.2);

/** Scale a spacing/size value and snap it to the device pixel grid. */
export const ms = (size: number, factor = 0.5): number =>
  PixelRatio.roundToNearestPixel(size + (size * scale - size) * factor);

export const screen = {
  width: SCREEN_W,
  height: SCREEN_H,
  isSmall: shortEdge < 360,
  isTablet: shortEdge >= 600,
};

/* -------------------------------------------------------------- spacing --- */
export const space = {
  xxs: ms(2),
  xs: ms(4),
  sm: ms(8),
  md: ms(12),
  lg: ms(16),
  xl: ms(20),
  xxl: ms(24),
  xxxl: ms(32),
  huge: ms(44),
} as const;

/** Horizontal page gutter - every screen uses this so edges line up. */
export const gutter = screen.isTablet ? ms(24) : ms(14);

/* --------------------------------------------------------------- radius --- */
export const radius = {
  xs: ms(6),
  sm: ms(10),
  md: ms(14),
  lg: ms(18),
  xl: ms(24),
  xxl: ms(30),
  pill: 999,
} as const;

/* ------------------------------------------------------------ elevation ---
 * Three steps. Shadows barely show on dark, so dark mode uses surfaceRaised
 * with a very light shadow.
 */
function makeElevation(p: Palette): Record<'none' | 'sm' | 'md' | 'lg', ViewStyle> {
  const shadow = (y: number, blur: number, opacity: number, depth: number): ViewStyle =>
    Platform.OS === 'android'
      ? { elevation: p.mode === 'dark' ? Math.max(1, Math.round(depth * 0.6)) : depth }
      : {
          shadowColor: p.shadow,
          shadowOffset: { width: 0, height: y },
          shadowRadius: blur,
          shadowOpacity: p.mode === 'dark' ? opacity * 1.8 : opacity,
        };
  return {
    none: {},
    sm: shadow(1, 2, 0.05, 1),
    md: shadow(3, 10, 0.07, 2),
    lg: shadow(8, 20, 0.10, 6),
  };
}

/* ----------------------------------------------------------- typography ---
 * Generous line heights, tighter letter-spacing as size grows.
 */
type Variant = {
  fontSize: number;
  lineHeight: number;
  fontWeight: TextStyle['fontWeight'];
  letterSpacing?: number;
  textTransform?: TextStyle['textTransform'];
};

const v = (
  fontSize: number,
  lineHeight: number,
  fontWeight: TextStyle['fontWeight'],
  letterSpacing = 0,
): Variant => ({ fontSize: ms(fontSize), lineHeight: ms(lineHeight), fontWeight, letterSpacing });

export const type = {
  display: v(30, 38, '800', -0.7),
  h1: v(24, 31, '800', -0.5),
  h2: v(19, 26, '800', -0.3),
  h3: v(17, 24, '700', -0.2),
  h4: v(15, 21, '700', -0.1),
  bodyLg: v(16, 24, '400'),
  body: v(14.5, 22, '400'),
  bodySm: v(13, 19, '400'),
  label: v(13.5, 18, '600', 0.1),
  labelSm: v(12, 16, '600', 0.1),
  price: v(16, 21, '800', -0.2),
  priceSm: v(14.5, 19, '800', -0.1),
  caption: v(11.5, 16, '500', 0.15),
  overline: { ...v(10.5, 14, '700', 1.1), textTransform: 'uppercase' as const },
  button: v(15, 20, '700', 0.15),
} as const;

export type TypeVariant = keyof typeof type;

/* ---------------------------------------------------------------- font ---
 * Plus Jakarta Sans, one file per weight in android/app/src/main/assets/fonts.
 * Android picks the face by file name, not fontWeight, so each weight maps to
 * its own family with fontWeight normal (otherwise you get fake bold on top).
 */
const FACE: Record<string, string> = {
  '100': 'Jakarta-Regular',
  '200': 'Jakarta-Regular',
  '300': 'Jakarta-Regular',
  '400': 'Jakarta-Regular',
  normal: 'Jakarta-Regular',
  '500': 'Jakarta-Medium',
  '600': 'Jakarta-SemiBold',
  '700': 'Jakarta-Bold',
  bold: 'Jakarta-Bold',
  '800': 'Jakarta-ExtraBold',
  '900': 'Jakarta-ExtraBold',
};

/** The font face for a weight, ready to spread into a text style. */
export function font(weight: TextStyle['fontWeight'] = '400'): TextStyle {
  return { fontFamily: FACE[String(weight)] ?? FACE['400'], fontWeight: 'normal' };
}

/* -------------------------------------------------------------- effects ---
 * Native gradients and box shadows (RN 0.76+, new arch).
 */
export const gradient = {
  /** Vertical, so the bottom edge is a single colour a sticky bar can match. */
  down: (from: string, to: string) => `linear-gradient(180deg, ${from} 0%, ${to} 100%)`,
  diagonal: (from: string, to: string) => `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
  /** A soft pool of light, used for the glow in the header's top corner. */
  glow: (color: string, at = '85% 0%') => `radial-gradient(circle at ${at}, ${color} 0%, transparent 60%)`,
};

/** Coloured light under a raised element - the thing that makes pink "glow". */
export const glowShadow = (color: string, y = 6, blur = 18) => `0px ${y}px ${blur}px 0px ${color}`;

/** Cap OS font scaling so layouts don't break at 200%. */
export const MAX_FONT_SCALE = 1.28;

/** RN 0.87 removed StyleSheet.absoluteFillObject; spreadable replacement. */
export const fillParent = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

/** Minimum tappable square. Anything interactive must reach this. */
export const HIT_SIZE = 44;
export const hitSlop = { top: 10, bottom: 10, left: 10, right: 10 };

export const currency = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  const whole = Number.isInteger(rounded);
  return `₹${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};

/* ---------------------------------------------------------------- theme --- */

export type ThemeMode = 'light' | 'dark';
export type ThemePreference = ThemeMode | 'system';

export interface Theme {
  /** Colours for the active mode. Short name because it is read constantly. */
  c: Palette;
  mode: ThemeMode;
  elevation: Record<'none' | 'sm' | 'md' | 'lg', ViewStyle>;
  /** User choice; 'system' follows the phone. */
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  /** Adapts a backend category pastel to the current mode. */
  tint: (hex?: string) => string;
}

const ThemeContext = createContext<Theme | undefined>(undefined);

export function ThemeProvider({
  children,
  initialPreference = 'system',
}: {
  children: React.ReactNode;
  initialPreference?: ThemePreference;
}) {
  const [preference, setPreference] = useState<ThemePreference>(initialPreference);
  const [systemMode, setSystemMode] = useState<ThemeMode>(Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');

  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) =>
      setSystemMode(colorScheme === 'dark' ? 'dark' : 'light'),
    );
    return () => sub.remove();
  }, []);

  const mode: ThemeMode = preference === 'system' ? systemMode : preference;
  // set before children render so `colors` and `themed()` resolve to this mode
  currentMode = mode;

  const value = useMemo<Theme>(() => {
    const c = mode === 'dark' ? dark : light;
    return {
      c,
      mode,
      elevation: makeElevation(c),
      preference,
      setPreference,
      tint: (hex?: string) => sectionTint(hex, c),
    };
  }, [mode, preference]);

  return React.createElement(ThemeContext.Provider, { value }, children);
}

export function useTheme(): Theme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}

/* ---------------------------------------------------------- live colour ---
 * Current palette. The provider sets it during render, before children,
 * so the getters below match the mode being painted.
 */
let currentMode: ThemeMode = 'light';

/** Builds an object whose every key reads from the active palette. */
function liveView<T extends object>(variants: Record<ThemeMode, T>): T {
  const view = {} as T;
  for (const key of Object.keys(variants.light) as (keyof T)[]) {
    Object.defineProperty(view, key, { get: () => variants[currentMode][key], enumerable: true });
  }
  return view;
}

/**
 * Active palette, readable anywhere including module scope.
 *
 * StyleSheet.create resolves values at import, so it can't follow runtime
 * theme changes. Reading `colors.ink` during render is fine (it's a getter);
 * for module-level styles use `themed()`.
 */
export const colors: Palette = liveView({ light, dark });

/** Elevation for the active palette, same live trick. */
export const elevation = liveView({ light: makeElevation(light), dark: makeElevation(dark) });

type NamedStyles = Record<string, ViewStyle | TextStyle | Record<string, unknown>>;

/**
 * `StyleSheet.create` replacement for colour-dependent styles. Both variants are
 * compiled at import and the object returns the one for the current mode, so
 * call sites stay `styles.row`.
 */
export function themed<T extends NamedStyles>(factory: (t: { c: Palette; elevation: Record<'none' | 'sm' | 'md' | 'lg', ViewStyle> }) => T): T {
  const build = (p: Palette) => StyleSheet.create(factory({ c: p, elevation: makeElevation(p) })) as T;
  return liveView({ light: build(light), dark: build(dark) });
}

/**
 * Build a StyleSheet from the current theme, cached per (factory, mode), so it's
 * only rebuilt when the mode flips.
 */
export function useStyles<T extends NamedStyles>(factory: (t: Theme) => T): T {
  const theme = useTheme();
  const cache = useRef<Map<ThemeMode, T>>(new Map());
  const hit = cache.current.get(theme.mode);
  if (hit) return hit;
  const built = StyleSheet.create(factory(theme)) as T;
  cache.current.set(theme.mode, built);
  return built;
}

/** Convenience for the very common "I only need the colours" case. */
export function useColors(): Palette {
  return useTheme().c;
}

