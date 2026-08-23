/**
 * Pure helpers for the eBay comps provider — no native or database imports, so
 * they stay directly testable (and so `ebay.ts` keeps its I/O in one place).
 */

import type { Card, SubType } from '../types';

/**
 * Percentile with linear interpolation.
 *
 * We report the 25th, never the median: the cheap end of the ask distribution
 * tracks the clearing price, while the middle is inflated by listings that
 * never sell and therefore accumulate.
 */
export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Search string for the Browse API. The printing is only worth including when
 * it is not the base one — "Normal" is not a word sellers put in listing titles.
 */
export function buildQuery(card: Card, subType: SubType): string {
  const parts = [card.name];
  if (card.number) parts.push(card.number);
  if (subType && subType.toLowerCase() !== 'normal') parts.push(subType);
  return parts.join(' ');
}
