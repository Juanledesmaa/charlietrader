/**
 * Collector-number parsing. Pure — no native imports — so it is directly
 * testable and shared by the catalog and the recognizer.
 *
 * The alpha prefix is NOT decoration. Verified live against the Pokemon catalog:
 * a plain `(\d{1,3})/(\d{1,3})` pattern dies completely on Trainer Galleries
 * (TG01/TG30), Crown Zenith Galarian Gallery (GG19/GG70), both Shiny Vaults, the
 * Radiant Collections, and bare-numbered promos.
 */

/** Slashed numbers, with or without an alpha prefix on either side. */
const SLASHED = /([A-Z]{0,4}\d{1,4})\s*\/\s*([A-Z]{0,4}\d{1,4})/gi;

/** Bare numbers: promos ('001') and set-coded promos ('SWSH284'). */
const BARE = /\b([A-Z]{2,5}\d{1,4}|\d{1,4})\b/gi;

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

  return out;
}
