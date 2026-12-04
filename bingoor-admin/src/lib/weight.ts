/** A weight in grams as people read it: 500 g, 1 kg, 1.25 kg. Empty when not given. */
export function formatWeight(grams?: number | null): string {
  if (typeof grams !== 'number' || !(grams > 0)) return '';
  if (grams < 1000) return `${Math.round(grams * 10) / 10} g`;
  return `${Math.round(grams / 10) / 100} kg`;
}

/**
 * Reads what the admin typed in the weight box: "500", "500 g", "500 gram", "500gm", "1 kg", "1.5 kilo", "1 kg 200 g".
 * Returns grams, null for an empty box, or NaN when it cannot be read.
 */
export function parseWeight(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/,/g, '.');
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  let grams = 0;
  let matched = '';
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(kgs?|kilo(?:gram)?s?|kilograms?|g|gm|gms|grams?|gram)\b/g)) {
    grams += Number(m[1]) * (/^k/.test(m[2]) ? 1000 : 1);
    matched += m[0];
  }
  if (!matched || t.replace(/\s+/g, '') !== matched.replace(/\s+/g, '')) return NaN;
  return Math.round(grams);
}

/** The weight box check before saving: '' when fine, else the message to show. */
export function weightProblem(text: string): string {
  const g = parseWeight(text);
  if (g === null) return '';
  if (Number.isNaN(g)) return 'Weight: write it like 500 gram, 750 g or 1 kg.';
  if (g < 500) return 'Weight must be at least 500 gram (or leave it empty).';
  return '';
}
