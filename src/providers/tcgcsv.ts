/**
 * TCGCSV — free public mirror of TCGplayer's own catalog + price API.
 *
 * Why this and not the official API: docs.tcgplayer.com states verbatim
 * "We are no longer granting new API access at this time." There is no form
 * and no waitlist.
 *
 * House rules TCGCSV asks callers to obey (obeyed below):
 *   - custom User-Agent (generic UAs are blocked)
 *   - ~100ms between requests
 *   - under 10,000 requests / 24h
 *
 * Measured cost of a full price refresh: 218 groups, mean 96.9ms/request,
 * 21.1s network, 6.9MB. With pacing applied, ~43s.
 */

import { db, rebuildFts, setMeta, getMeta } from '../db';
import type { CardCatalog, PriceProvider } from './types';
import type { Card, CardMatch, PricePoint, SubType, SyncReport } from '../types';
import { normalizeNumber } from '../cardNumber';

const BASE = 'https://tcgcsv.com/tcgplayer';
const POKEMON_CATEGORY = 3;
const UA = 'charlietrader/0.1 (personal card inventory tool)';
const PACE_MS = 100;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`TCGCSV ${path} -> HTTP ${res.status}`);
  return (await res.json()) as T;
}

interface RawGroup {
  groupId: number;
  name: string;
  abbreviation: string | null;
  publishedOn: string | null;
  categoryId: number;
}
interface RawExtended {
  name: string;
  displayName: string;
  value: string;
}
interface RawProduct {
  productId: number;
  name: string;
  cleanName: string;
  imageUrl: string | null;
  categoryId: number;
  groupId: number;
  url: string | null;
  extendedData?: RawExtended[];
}
interface RawPrice {
  productId: number;
  lowPrice: number | null;
  midPrice: number | null;
  highPrice: number | null;
  marketPrice: number | null;
  directLowPrice: number | null;
  subTypeName: string;
}
interface Envelope<T> {
  success: boolean;
  errors: string[];
  results: T[];
}

function ext(p: RawProduct, key: string): string | null {
  return p.extendedData?.find((e) => e.name === key)?.value ?? null;
}

export class TcgCsvCatalog implements CardCatalog {
  async isEmpty(): Promise<boolean> {
    const h = await db();
    const row = await h.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM cards');
    return (row?.n ?? 0) === 0;
  }

  async sync(opts?: {
    force?: boolean;
    onProgress?: (done: number, total: number) => void;
  }): Promise<SyncReport> {
    const started = Date.now();
    const errors: string[] = [];
    const h = await db();

    const groups = await getJson<Envelope<RawGroup>>(`/${POKEMON_CATEGORY}/groups`);
    const list = groups.results ?? [];

    await h.withTransactionAsync(async () => {
      for (const g of list) {
        await h.runAsync(
          `INSERT INTO sets(group_id,category_id,name,abbreviation,published_on,synced_at)
           VALUES(?,?,?,?,?,?)
           ON CONFLICT(group_id) DO UPDATE SET
             name=excluded.name, abbreviation=excluded.abbreviation,
             published_on=excluded.published_on, synced_at=excluded.synced_at`,
          g.groupId,
          g.categoryId ?? POKEMON_CATEGORY,
          g.name,
          g.abbreviation,
          g.publishedOn,
          Date.now()
        );
      }
    });

    let cardsUpserted = 0;
    let pricesUpserted = 0;

    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      opts?.onProgress?.(i + 1, list.length);
      try {
        const products = await getJson<Envelope<RawProduct>>(`/${POKEMON_CATEGORY}/${g.groupId}/products`);
        await sleep(PACE_MS);
        const prices = await getJson<Envelope<RawPrice>>(`/${POKEMON_CATEGORY}/${g.groupId}/prices`);
        await sleep(PACE_MS);

        const now = Date.now();
        await h.withTransactionAsync(async () => {
          for (const p of products.results ?? []) {
            const num = ext(p, 'Number');
            await h.runAsync(
              `INSERT INTO cards(product_id,group_id,name,clean_name,number,number_norm,rarity,image_url,tcgplayer_url)
               VALUES(?,?,?,?,?,?,?,?,?)
               ON CONFLICT(product_id) DO UPDATE SET
                 name=excluded.name, clean_name=excluded.clean_name,
                 number=excluded.number, number_norm=excluded.number_norm,
                 rarity=excluded.rarity, image_url=excluded.image_url,
                 tcgplayer_url=excluded.tcgplayer_url`,
              p.productId,
              p.groupId,
              p.name,
              p.cleanName ?? p.name,
              num,
              normalizeNumber(num),
              ext(p, 'Rarity'),
              p.imageUrl,
              p.url
            );
            cardsUpserted++;
          }
          for (const pr of prices.results ?? []) {
            await h.runAsync(
              `INSERT INTO prices(product_id,sub_type_name,low,mid,high,market,direct_low,fetched_at)
               VALUES(?,?,?,?,?,?,?,?)
               ON CONFLICT(product_id,sub_type_name) DO UPDATE SET
                 low=excluded.low, mid=excluded.mid, high=excluded.high,
                 market=excluded.market, direct_low=excluded.direct_low,
                 fetched_at=excluded.fetched_at`,
              pr.productId,
              pr.subTypeName,
              pr.lowPrice,
              pr.midPrice,
              pr.highPrice,
              pr.marketPrice,
              pr.directLowPrice,
              now
            );
            pricesUpserted++;
          }
        });
      } catch (e) {
        errors.push(`group ${g.groupId} (${g.name}): ${String(e)}`);
      }
    }

    await rebuildFts();
    await setMeta('catalog_synced_at', String(Date.now()));
    await setMeta('prices_synced_at', String(Date.now()));

    return {
      setsSynced: list.length,
      cardsUpserted,
      pricesUpserted,
      durationMs: Date.now() - started,
      errors,
    };
  }

  async lookupByNumber(numberToken: string): Promise<CardMatch[]> {
    const norm = normalizeNumber(numberToken);
    if (!norm) return [];
    const h = await db();
    const rows = await h.getAllAsync<any>(
      `SELECT c.*, s.name AS set_name FROM cards c
         JOIN sets s ON s.group_id = c.group_id
        WHERE c.number_norm = ?
        ORDER BY s.published_on DESC
        LIMIT 25`,
      norm
    );
    return rows.map((r) => ({ card: rowToCard(r), confidence: 0.9, reason: 'number-exact' as const }));
  }

  async searchByName(query: string, limit = 25): Promise<CardMatch[]> {
    const q = query.trim();
    if (!q) return [];
    const h = await db();
    // Prefix-match every token so partial OCR text still finds the card.
    const match = q
      .replace(/["*]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => `"${t}"*`)
      .join(' ');
    if (!match) return [];
    try {
      const rows = await h.getAllAsync<any>(
        `SELECT c.*, s.name AS set_name, bm25(cards_fts) AS score
           FROM cards_fts
           JOIN cards c ON c.product_id = cards_fts.rowid
           JOIN sets  s ON s.group_id  = c.group_id
          WHERE cards_fts MATCH ?
          ORDER BY score
          LIMIT ?`,
        match,
        limit
      );
      return rows.map((r) => ({ card: rowToCard(r), confidence: 0.5, reason: 'name-fts' as const }));
    } catch {
      // FTS syntax can reject odd OCR output. Fall back to LIKE rather than
      // showing the operator an error mid-scan.
      const rows = await h.getAllAsync<any>(
        `SELECT c.*, s.name AS set_name FROM cards c
           JOIN sets s ON s.group_id = c.group_id
          WHERE c.name LIKE ? LIMIT ?`,
        `%${q}%`,
        limit
      );
      return rows.map((r) => ({ card: rowToCard(r), confidence: 0.35, reason: 'name-fts' as const }));
    }
  }

  async getCard(productId: number): Promise<Card | null> {
    const h = await db();
    const r = await h.getFirstAsync<any>(
      `SELECT c.*, s.name AS set_name FROM cards c
         JOIN sets s ON s.group_id = c.group_id
        WHERE c.product_id = ?`,
      productId
    );
    return r ? rowToCard(r) : null;
  }

  async variantsFor(productId: number): Promise<SubType[]> {
    const h = await db();
    const rows = await h.getAllAsync<{ sub_type_name: string }>(
      `SELECT DISTINCT sub_type_name FROM prices WHERE product_id=? ORDER BY sub_type_name`,
      productId
    );
    return rows.map((r) => r.sub_type_name);
  }
}

export class TcgCsvPrices implements PriceProvider {
  async getPrice(productId: number, subType: SubType): Promise<PricePoint | null> {
    const h = await db();
    const r = await h.getFirstAsync<any>(
      `SELECT * FROM prices WHERE product_id=? AND sub_type_name=?`,
      productId,
      subType
    );
    return r ? rowToPrice(r) : null;
  }

  async getAllPrices(productId: number): Promise<PricePoint[]> {
    const h = await db();
    const rows = await h.getAllAsync<any>(
      `SELECT * FROM prices WHERE product_id=? ORDER BY sub_type_name`,
      productId
    );
    return rows.map(rowToPrice);
  }

  /** Prices only — the catalog itself rarely changes, so skip /products here. */
  async refreshPrices(opts?: { onProgress?: (done: number, total: number) => void }): Promise<SyncReport> {
    const started = Date.now();
    const errors: string[] = [];
    const h = await db();
    const groups = await h.getAllAsync<{ group_id: number }>('SELECT group_id FROM sets');
    let pricesUpserted = 0;

    for (let i = 0; i < groups.length; i++) {
      opts?.onProgress?.(i + 1, groups.length);
      try {
        const prices = await getJson<Envelope<RawPrice>>(
          `/${POKEMON_CATEGORY}/${groups[i].group_id}/prices`
        );
        await sleep(PACE_MS);
        const now = Date.now();
        await h.withTransactionAsync(async () => {
          for (const pr of prices.results ?? []) {
            await h.runAsync(
              `INSERT INTO prices(product_id,sub_type_name,low,mid,high,market,direct_low,fetched_at)
               VALUES(?,?,?,?,?,?,?,?)
               ON CONFLICT(product_id,sub_type_name) DO UPDATE SET
                 low=excluded.low, mid=excluded.mid, high=excluded.high,
                 market=excluded.market, direct_low=excluded.direct_low,
                 fetched_at=excluded.fetched_at`,
              pr.productId,
              pr.subTypeName,
              pr.lowPrice,
              pr.midPrice,
              pr.highPrice,
              pr.marketPrice,
              pr.directLowPrice,
              now
            );
            pricesUpserted++;
          }
        });
      } catch (e) {
        errors.push(`group ${groups[i].group_id}: ${String(e)}`);
      }
    }
    await setMeta('prices_synced_at', String(Date.now()));
    return {
      setsSynced: groups.length,
      cardsUpserted: 0,
      pricesUpserted,
      durationMs: Date.now() - started,
      errors,
    };
  }

  async lastUpdatedAt(): Promise<Date | null> {
    const v = await getMeta('prices_synced_at');
    return v ? new Date(Number(v)) : null;
  }
}

function rowToCard(r: any): Card {
  return {
    productId: r.product_id,
    groupId: r.group_id,
    name: r.name,
    cleanName: r.clean_name,
    number: r.number,
    numberNorm: r.number_norm,
    rarity: r.rarity,
    imageUrl: r.image_url,
    tcgplayerUrl: r.tcgplayer_url,
    setName: r.set_name,
  };
}

function rowToPrice(r: any): PricePoint {
  return {
    productId: r.product_id,
    subTypeName: r.sub_type_name,
    low: r.low,
    mid: r.mid,
    high: r.high,
    market: r.market,
    directLow: r.direct_low,
    fetchedAt: r.fetched_at,
  };
}
