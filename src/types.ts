/** Domain types. Game-agnostic where it costs nothing — Pokemon ships first. */

/**
 * TCGplayer's printing dimension, verbatim from TCGCSV `subTypeName`.
 * NOT free text: a collector number identifies a product, a subType identifies
 * the printing, and the two together identify a price. Silver Tempest returns
 * 391 price rows across 253 products via exactly this split.
 */
export type SubType = string; // 'Normal' | 'Holofoil' | 'Reverse Holofoil' | '1st Edition' | ...

export const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DMG'] as const;
export type Condition = (typeof CONDITIONS)[number];

export interface CardSet {
  groupId: number;
  categoryId: number;
  name: string;
  abbreviation: string | null;
  publishedOn: string | null;
}

export interface Card {
  productId: number;
  groupId: number;
  name: string;
  cleanName: string;
  /** Verbatim catalog value: '4/102', 'TG01/TG30', 'GG19/GG70', '001', 'SWSH284'. */
  number: string | null;
  /** Uppercased, whitespace-stripped. Match against this, never a parsed numerator. */
  numberNorm: string | null;
  rarity: string | null;
  imageUrl: string | null;
  tcgplayerUrl: string | null;
  setName?: string;
}

export interface PricePoint {
  productId: number;
  subTypeName: SubType;
  low: number | null;
  mid: number | null;
  high: number | null;
  /** Sold-derived. This is the number that goes on screen as "market". */
  market: number | null;
  directLow: number | null;
  fetchedAt: number;
}

export interface AskSummary {
  /** 25th percentile of the cheapest active listings. Never the median. */
  p25: number;
  median: number;
  sampleN: number;
  fetchedAt: number;
}

export interface CardMatch {
  card: Card;
  /** 0..1. Exact number match on a known set scores highest. */
  confidence: number;
  reason: 'number-exact' | 'number-in-set' | 'name-fts';
}

export interface RecognitionResult {
  rawText: string;
  /** Number-shaped tokens pulled from the crops, in priority order. */
  numberTokens: string[];
  candidates: CardMatch[];
}

export interface InventoryItem {
  id: number;
  productId: number;
  subTypeName: SubType;
  condition: Condition;
  qty: number;
  myPrice: number | null;
  marketAtAdd: number | null;
  askAtAdd: number | null;
  photoUri: string | null;
  notes: string | null;
  createdAt: number;
  printedAt: number | null;
  // joined for display
  card?: Card;
}

export interface TagSpec {
  inventoryId: number;
  name: string;
  setLine: string;
  condition: Condition;
  price: number;
  /** 50x30mm at 203dpi. */
  widthPx: number;
  heightPx: number;
}

export interface SyncReport {
  setsSynced: number;
  cardsUpserted: number;
  pricesUpserted: number;
  durationMs: number;
  errors: string[];
}

export interface PriceRule {
  /** Fraction of market you ask. 0.85 = 85%. */
  pct: number;
  /** Round the result to this increment. 0.25 = quarters. 0 = no rounding. */
  rounding: number;
  /** Never price below this. */
  floor: number;
}

export type ConditionMultipliers = Record<Condition, number>;
