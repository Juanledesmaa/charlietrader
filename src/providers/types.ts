/**
 * Provider seams.
 *
 * Every external dependency sits behind one of these. That is the whole point:
 * TCGCSV is a free, unlicensed, bus-factor-1 hobby mirror and eBay could tighten
 * its terms tomorrow. Swapping either one — or moving all of it to a backend —
 * means writing one new implementation, not a rewrite.
 *
 * Growth path (see docs/designs/charlietrader-mvp.md):
 *   PriceProvider   -> JustTCG $19/mo, Scrydex $29/mo
 *   CompsProvider   -> Apify eBay sold-listings actor
 *   CardRecognizer  -> Ximilar /collectibles/v2/tcg_id
 *   LabelPrinter    -> Niimbot over BLE
 */

import type {
  AskSummary,
  Card,
  CardMatch,
  PricePoint,
  RecognitionResult,
  SubType,
  SyncReport,
  TagSpec,
} from '../types';

export interface CardCatalog {
  /** Full catalog pull. Forced by TCGCSV having no per-card search endpoint. */
  sync(opts?: { force?: boolean; onProgress?: (done: number, total: number) => void }): Promise<SyncReport>;
  /** Exact match on the catalog's own `number` value. Never a parsed numerator. */
  lookupByNumber(numberToken: string): Promise<CardMatch[]>;
  searchByName(query: string, limit?: number): Promise<CardMatch[]>;
  getCard(productId: number): Promise<Card | null>;
  /** Distinct priced printings for a product. Drives the variant control. */
  variantsFor(productId: number): Promise<SubType[]>;
  isEmpty(): Promise<boolean>;
}

export interface PriceProvider {
  getPrice(productId: number, subType: SubType): Promise<PricePoint | null>;
  getAllPrices(productId: number): Promise<PricePoint[]>;
  refreshPrices(opts?: { onProgress?: (done: number, total: number) => void }): Promise<SyncReport>;
  lastUpdatedAt(): Promise<Date | null>;
}

export interface CompsProvider {
  /**
   * Active listings only. eBay's sold data (Marketplace Insights) is
   * "restricted and not open to new users" — this is asks, and the UI must
   * label it as asks.
   */
  getAsks(card: Card, subType: SubType): Promise<AskSummary | null>;
  isConfigured(): Promise<boolean>;
}

export interface CardRecognizer {
  /** `imageHeight` lets the implementation weight text near the bottom of the
   *  card, where collector numbers live, without cropping the file. */
  recognize(photoUri: string, imageHeight?: number): Promise<RecognitionResult>;
}

export interface LabelPrinter {
  /** Returns a file:// uri to a rendered PNG. */
  render(tag: TagSpec): Promise<string>;
  /** MVP: share sheet. Later: BLE straight to the Niimbot. */
  print(tag: TagSpec): Promise<void>;
  readonly kind: 'share-sheet' | 'niimbot-ble';
}
