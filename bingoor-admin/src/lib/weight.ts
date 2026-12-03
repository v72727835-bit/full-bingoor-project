/** A weight in grams as people read it: 500 g, 1 kg, 1.25 kg. Empty when not given. */
export function formatWeight(grams?: number | null): string {
  if (typeof grams !== 'number' || !(grams > 0)) return '';
  if (grams < 1000) return `${Math.round(grams * 10) / 10} g`;
  return `${Math.round(grams / 10) / 100} kg`;
}
