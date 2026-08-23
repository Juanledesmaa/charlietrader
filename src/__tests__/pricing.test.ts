/**
 * Run: npm test   (Node 24 strips types natively — no jest, no babel, no ts-node)
 *
 * These exercise the real source modules, not copies.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { extractNumberTokens, normalizeNumber } from '../cardNumber.ts';
import {
  DEFAULT_CONDITION_MULTIPLIERS,
  DEFAULT_PRICE_RULE,
  blendedEstimate,
  defaultSubType,
  formatUsd,
  roundTo,
  suggestPrice,
} from '../pricing.ts';
import { buildQuery, percentile } from '../providers/ebayMath.ts';

test('normalizeNumber uppercases and strips whitespace', () => {
  assert.equal(normalizeNumber('tg01/tg30'), 'TG01/TG30');
  assert.equal(normalizeNumber(' 4 / 102 '), '4/102');
  assert.equal(normalizeNumber(''), null);
  assert.equal(normalizeNumber(null), null);
});

test('extractNumberTokens handles every real Pokemon number format', () => {
  // The formats a naive (\d{1,3})/(\d{1,3}) regex silently drops. Each of these
  // is a real set: Trainer Gallery, Galarian Gallery, promos, set-coded promos.
  const cases: Array<[string, string]> = [
    ['4/102', '4/102'],
    ['025/165', '025/165'],
    ['TG01/TG30', 'TG01/TG30'],
    ['GG19/GG70', 'GG19/GG70'],
    ['SV049/SV122', 'SV049/SV122'],
    ['001', '001'],
    ['SWSH284', 'SWSH284'],
    ['XY177', 'XY177'],
    ['BW50', 'BW50'],
    // Alternate-art variants share a number and differ only by a suffix letter.
    ['074a/147', '074A/147'],
    ['050b/147', '050B/147'],
    // A few promos are numbered as words.
    ['THREE', 'THREE'],
  ];
  for (const [input, expected] of cases) {
    assert.ok(
      extractNumberTokens(input).includes(expected),
      `${input} should yield ${expected}, got ${JSON.stringify(extractNumberTokens(input))}`
    );
  }
});

test('extractNumberTokens finds a number inside surrounding OCR noise', () => {
  const ocr = 'Illus. Mitsuhiro Arita   TG01/TG30   ©2022 Pokémon';
  assert.ok(extractNumberTokens(ocr).includes('TG01/TG30'));
});

test('extractNumberTokens puts slashed forms before bare ones', () => {
  const tokens = extractNumberTokens('4/102');
  assert.equal(tokens[0], '4/102', 'slashed form must be tried first');
});

test('extractNumberTokens is empty for text with no numbers', () => {
  assert.deepEqual(extractNumberTokens('Charizard'), []);
  assert.deepEqual(extractNumberTokens(''), []);
});

test('roundTo respects the increment', () => {
  // Nearest quarter, not "always up": the midpoint between 10.00 and 10.25 is
  // 10.125, so 10.11 belongs to 10.00 and 10.13 to 10.25.
  assert.equal(roundTo(10.11, 0.25), 10.0);
  assert.equal(roundTo(10.13, 0.25), 10.25);
  assert.equal(roundTo(10.4, 0.25), 10.5);
  // Zero increment falls back to plain cents.
  assert.equal(roundTo(10.129, 0), 10.13);
});

test('suggestPrice applies condition then percent then rounding then floor', () => {
  const m = DEFAULT_CONDITION_MULTIPLIERS;
  const r = DEFAULT_PRICE_RULE; // 85%, round .25, floor $1

  // 100 * 1.00 * 0.85 = 85
  assert.equal(suggestPrice(100, 'NM', m, r), 85);
  // 100 * 0.85 * 0.85 = 72.25
  assert.equal(suggestPrice(100, 'LP', m, r), 72.25);
  // 100 * 0.30 * 0.85 = 25.5 -> rounds to 25.5
  assert.equal(suggestPrice(100, 'DMG', m, r), 25.5);
});

test('suggestPrice never returns below the floor', () => {
  // 0.10 * 0.30 * 0.85 = 0.0255, floor is 1.00
  assert.equal(suggestPrice(0.1, 'DMG', DEFAULT_CONDITION_MULTIPLIERS, DEFAULT_PRICE_RULE), 1);
});

test('suggestPrice returns null rather than fabricating a number', () => {
  const m = DEFAULT_CONDITION_MULTIPLIERS;
  const r = DEFAULT_PRICE_RULE;
  assert.equal(suggestPrice(null, 'NM', m, r), null);
  assert.equal(suggestPrice(0, 'NM', m, r), null);
  assert.equal(suggestPrice(NaN, 'NM', m, r), null);
});

test('blendedEstimate degrades to whichever number exists', () => {
  assert.equal(blendedEstimate(90, 110), 100);
  assert.equal(blendedEstimate(90, null), 90);
  assert.equal(blendedEstimate(null, 110), 110);
  assert.equal(blendedEstimate(null, null), null);
});

test('formatUsd shows an em dash rather than NaN', () => {
  assert.equal(formatUsd(89.4), '89.40');
  assert.equal(formatUsd(null), '—');
  assert.equal(formatUsd(NaN), '—');
});

test('defaultSubType binds silently when there is only one printing', () => {
  assert.equal(defaultSubType(['Normal'], 'Common'), 'Normal');
  assert.equal(defaultSubType(['Holofoil'], 'Rare Holo'), 'Holofoil');
});

test('defaultSubType uses rarity to guess holo, and never guesses Reverse', () => {
  const v = ['Normal', 'Holofoil', 'Reverse Holofoil'];
  assert.equal(defaultSubType(v, 'Rare Holo'), 'Holofoil');
  assert.equal(defaultSubType(v, 'Common'), 'Normal');
  // "Reverse Holo" rarity must not select Holofoil — Reverse is its own price,
  // and guessing wrong here is the 2-4x mispricing failure mode.
  assert.equal(defaultSubType(v, 'Reverse Holo'), 'Normal');
});

test('defaultSubType returns null with no priced printings', () => {
  assert.equal(defaultSubType([], 'Common'), null);
});

test('percentile interpolates and prefers the bottom of the ask distribution', () => {
  const asks = [10, 12, 14, 20, 100];
  assert.equal(percentile(asks, 0), 10);
  assert.equal(percentile(asks, 0.5), 14);
  assert.equal(percentile(asks, 1), 100);
  // p25 sits well below the median, which is the entire point: the cheap end of
  // the ask distribution tracks the clearing price, the middle does not.
  assert.ok(percentile(asks, 0.25) < percentile(asks, 0.5));
});

test('percentile survives degenerate input', () => {
  assert.ok(Number.isNaN(percentile([], 0.25)));
  assert.equal(percentile([7], 0.25), 7);
});

test('buildQuery includes the printing only when it is not Normal', () => {
  const card = {
    productId: 1,
    groupId: 1,
    name: 'Charizard VMAX',
    cleanName: 'Charizard VMAX',
    number: '074/073',
    numberNorm: '074/073',
    rarity: 'Secret Rare',
    imageUrl: null,
    tcgplayerUrl: null,
  };
  assert.equal(buildQuery(card, 'Normal'), 'Charizard VMAX 074/073');
  assert.equal(buildQuery(card, 'Holofoil'), 'Charizard VMAX 074/073 Holofoil');
});
