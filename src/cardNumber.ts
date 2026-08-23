/**
 * Collector-number parsing. Pure — no native imports — so it is directly
 * testable and shared by the catalog and the recognizer.
 *
 * The alpha prefix is NOT decoration. Verified live against the Pokemon catalog:
 * a plain `(\d{1,3})/(\d{1,3})` pattern dies completely on Trainer Galleries
 * (TG01/TG30), Crown Zenith Galarian Gallery (GG19/GG70), both Shiny Vaults, the
 * Radiant Collections, and bare-numbered promos.
 */

/**
 * Slashed numbers. The alpha PREFIX covers Trainer/Galarian Galleries
 * (TG01/TG30, GG19/GG70); the optional trailing letter covers alternate-art
 * variants that share a number (074a/147, 074b/147, 050a/147).
 */
const SLASHED = /([A-Z]{0,4}\d{1,4}[A-Z]?)\s*\/\s*([A-Z]{0,4}\d{1,4}[A-Z]?)/gi;

/** Bare numbers: promos ('001'), set-coded promos ('SWSH284', 'BW50'). */
const BARE = /\b([A-Z]{1,5}\d{1,4}[A-Z]?|\d{1,4}[A-Z]?)\b/gi;

/**
 * A handful of promos are numbered as English words rather than digits
 * (McDonald's and similar sets). Cheap to cover, and they are otherwise
 * unreachable through the number lane entirely.
 */
const WORD_NUMBERS = [
  'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX',
  'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE',
];

/**
 * Uppercase and strip whitespace. Matching compares against the catalog's own
 * value, so the code never needs to understand any particular number format.
 */
export function normalizeNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const n = String(raw).toUpperCase().replace(/\s+/g, '');
  return n.length ? n : null;
}

/** Number-shaped tokens from OCR text, slashed forms first. */
export function extractNumberTokens(text: string): string[] {
  if (!text) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (t: string) => {
    const n = t.toUpperCase().replace(/\s+/g, '');
    if (n && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  };

  for (const m of text.matchAll(SLASHED)) push(`${m[1]}/${m[2]}`);
  for (const m of text.matchAll(BARE)) push(m[1]);

  const upper = text.toUpperCase();
  for (const w of WORD_NUMBERS) {
    if (new RegExp(`\\b${w}\\b`).test(upper)) push(w);
  }

  return out;
}
