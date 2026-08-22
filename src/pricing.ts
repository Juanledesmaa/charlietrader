import type { Condition, ConditionMultipliers, PriceRule, SubType } from './types';

/**
 * Condition pricing is arithmetic this app performs, not a price it fetches.
 *
 * TCGCSV carries no SKU-level data, so Near Mint vs Lightly Played is simply
 * unavailable from the free stack. TCGplayer's `marketPrice` is effectively a
 * Near Mint number, and everything else is derived from it with a multiplier
 * the operator sets to match how they actually price.
 */
export const DEFAULT_CONDITION_MULTIPLIERS: ConditionMultipliers = {
  NM: 1.0,
  LP: 0.85,
  MP: 0.7,
  HP: 0.5,
  DMG: 0.3,
};

export const DEFAULT_PRICE_RULE: PriceRule = {
  pct: 0.85,
  rounding: 0.25,
  floor: 1.0,
};

export function roundTo(value: number, increment: number): number {
  if (!increment || increment <= 0) return Math.round(value * 100) / 100;
  return Math.round(value / increment) * increment;
}

/**
 * The suggested ask. Bulk mode pre-fills this; single mode leaves the field
 * blank for manual entry.
 *
 * Returns null when there is no market price — never fabricate a number.
 */
export function suggestPrice(
  market: number | null | undefined,
  condition: Condition,
  multipliers: ConditionMultipliers,
  rule: PriceRule
): number | null {
  if (market == null || !Number.isFinite(market) || market <= 0) return null;
  const mult = multipliers[condition] ?? 1;
  const raw = market * mult * rule.pct;
  const rounded = roundTo(raw, rule.rounding);
  return Math.max(rounded, rule.floor);
}

/**
 * The blended figure.
 *
 * Deliberately NOT called "value" or "worth" anywhere in the UI. TCGplayer market
 * is sold-derived; eBay asks are what sellers want, which runs 20-40% high (2-3x
 * on illiquid cards) because overpriced cards don't sell and accumulate in the
 * active pool. Averaging them produces a number that measures nothing in
 * particular, so it ships labeled "asks-based estimate" and never as the headline.
 */
export function blendedEstimate(market: number | null, askP25: number | null): number | null {
  if (market == null && askP25 == null) return null;
  if (market == null) return askP25;
  if (askP25 == null) return market;
  return Math.round(((market + askP25) / 2) * 100) / 100;
}

export function formatUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return v.toFixed(2);
}

/**
 * Default printing when a product has more than one.
 *
 * A collector number identifies a product, not a printing. Guessing 'Normal'
 * for everything silently misprices holos and reverse holos by 2-4x — which is
 * exactly the high-value inventory. Rarity is the only signal available offline,
 * so use it, then let one tap correct it.
 */
export function defaultSubType(variants: SubType[], rarity: string | null | undefined): SubType | null {
  if (!variants.length) return null;
  if (variants.length === 1) return variants[0];
  const r = (rarity ?? '').toLowerCase();
  if (r.includes('holo') && !r.includes('reverse')) {
    const holo = variants.find((v) => v.toLowerCase() === 'holofoil');
    if (holo) return holo;
  }
  const normal = variants.find((v) => v.toLowerCase() === 'normal');
  return normal ?? variants[0];
}
