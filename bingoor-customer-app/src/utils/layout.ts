import { useWindowDimensions } from 'react-native';
import { gutter, ms, space } from '../theme';

export interface Grid {
  columns: number;
  cardWidth: number;
  gap: number;
  /** Content padding that keeps the grid aligned with the rest of the page. */
  padding: number;
}

/** How many cards fit the screen (2 on phones, more in landscape/tablets). Updates on rotation/resize. */
export function useGrid(minCardWidth = 112, gap = space.sm): Grid {
  const { width } = useWindowDimensions();
  const padding = gutter;
  const usable = width - padding * 2;

  const columns = Math.max(2, Math.floor((usable + gap) / (ms(minCardWidth) + gap)));
  const cardWidth = Math.floor((usable - gap * (columns - 1)) / columns);

  return { columns, cardWidth, gap, padding };
}

/** Rail card width. Default leaves the next card half visible so it's obvious the row scrolls. */
export function useRailCardWidth(fraction = 0.33, max = 158): number {
  const { width } = useWindowDimensions();
  return Math.min(Math.round(width * fraction), ms(max));
}

/** FlatList tuning for product grids (small initial render and batches) for low-end phones. */
export const productGridPerf = {
  initialNumToRender: 8,
  maxToRenderPerBatch: 8,
  windowSize: 7,
  removeClippedSubviews: true,
} as const;
