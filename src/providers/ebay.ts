/**
 * eBay Browse API — ACTIVE listings only.
 *
 * Sold comps are not available: Marketplace Insights is, per eBay's own docs,
 * "restricted and not open to new users at this time", and the Finding API was
 * decommissioned 2025-02-05 (live probe: HTTP 418). Scraping is out — robots.txt
 * disallows the sold-search path and the User Agreement was amended 2026-01-20 to
 * explicitly prohibit LLM-driven bots.
 *
 * So this returns ASKS. The UI labels them as asks. Never as value or worth.
 *
 * Credentials live in expo-secure-store, entered once in Settings. This is a
 * single-operator sideloaded app: the key is the operator's own, on the
 * operator's own phone. That assumption breaks the moment the APK is shared —
 * see docs/designs/charlietrader-mvp.md, Distribution Plan.
 */

import * as SecureStore from 'expo-secure-store';
import { db } from '../db';
import type { CompsProvider } from './types';
import type { AskSummary, Card, SubType } from '../types';

const OAUTH = 'https://api.ebay.com/identity/v1/oauth2/token';
const SEARCH = 'https://api.ebay.com/buy/browse/v1/item_summary/search';
const SCOPE = 'https://api.ebay.com/oauth/api_scope';
/** Trading Card Games > CCG Individual Cards */
const CATEGORY_CCG_SINGLES = '183454';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const K_ID = 'ebay_client_id';
const K_SECRET = 'ebay_client_secret';

let _token: { value: string; expiresAt: number } | null = null;

export async function saveEbayCredentials(clientId: string, clientSecret: string): Promise<void> {
  await SecureStore.setItemAsync(K_ID, clientId);
  await SecureStore.setItemAsync(K_SECRET, clientSecret);
  _token = null;
}

export async function clearEbayCredentials(): Promise<void> {
  await SecureStore.deleteItemAsync(K_ID);
  await SecureStore.deleteItemAsync(K_SECRET);
  _token = null;
}

async function credentials(): Promise<{ id: string; secret: string } | null> {
  const id = await SecureStore.getItemAsync(K_ID);
  const secret = await SecureStore.getItemAsync(K_SECRET);
  return id && secret ? { id, secret } : null;
}

/** base64 without relying on Buffer, which RN does not ship. */
function b64(input: string): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < input.length; i += 3) {
    const c1 = input.charCodeAt(i);
    const c2 = input.charCodeAt(i + 1);
    const c3 = input.charCodeAt(i + 2);
    out += chars[c1 >> 2];
    out += chars[((c1 & 3) << 4) | (Number.isNaN(c2) ? 0 : c2 >> 4)];
    out += Number.isNaN(c2) ? '=' : chars[((c2 & 15) << 2) | (Number.isNaN(c3) ? 0 : c3 >> 6)];
    out += Number.isNaN(c3) ? '=' : chars[c3 & 63];
  }
  return out;
}

async function token(): Promise<string | null> {
  if (_token && _token.expiresAt > Date.now() + 60_000) return _token.value;
  const creds = await credentials();
  if (!creds) return null;
  const res = await fetch(OAUTH, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${b64(`${creds.id}:${creds.secret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: `grant_type=client_credentials&scope=${encodeURIComponent(SCOPE)}`,
  });
  if (!res.ok) throw new Error(`eBay OAuth HTTP ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  _token = { value: j.access_token, expiresAt: Date.now() + j.expires_in * 1000 };
  return _token.value;
}

/** 25th percentile, linear interpolation. The bottom of the ask distribution
 *  tracks the clearing price far better than the middle does. */
export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function buildQuery(card: Card, subType: SubType): string {
  const parts = [card.name];
  if (card.number) parts.push(card.number);
  if (subType && subType.toLowerCase() !== 'normal') parts.push(subType);
  return parts.join(' ');
}

export class EbayComps implements CompsProvider {
  async isConfigured(): Promise<boolean> {
    return (await credentials()) !== null;
  }

  async getAsks(card: Card, subType: SubType): Promise<AskSummary | null> {
    const h = await db();
    const cached = await h.getFirstAsync<any>(
      `SELECT * FROM ebay_asks WHERE product_id=? AND sub_type_name=?`,
      card.productId,
      subType
    );
    if (cached && Date.now() - cached.fetched_at < CACHE_TTL_MS) {
      return {
        p25: cached.ask_p25,
        median: cached.ask_median,
        sampleN: cached.sample_n,
        fetchedAt: cached.fetched_at,
      };
    }

    let t: string | null;
    try {
      t = await token();
    } catch {
      return cachedOrNull(cached);
    }
    if (!t) return cachedOrNull(cached);

    const url =
      `${SEARCH}?q=${encodeURIComponent(buildQuery(card, subType))}` +
      `&category_ids=${CATEGORY_CCG_SINGLES}&limit=50&sort=price&filter=buyingOptions:{FIXED_PRICE}`;

    let items: any[];
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${t}`,
          'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
        },
      });
      if (!res.ok) return cachedOrNull(cached);
      const j = (await res.json()) as { itemSummaries?: any[] };
      items = j.itemSummaries ?? [];
    } catch {
      // Offline is the expected case at a card show. Stale beats blocking.
      return cachedOrNull(cached);
    }

    const prices = items
      .map((it) => Number(it?.price?.value))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);

    if (!prices.length) return cachedOrNull(cached);

    const summary: AskSummary = {
      p25: Math.round(percentile(prices, 0.25) * 100) / 100,
      median: Math.round(percentile(prices, 0.5) * 100) / 100,
      sampleN: prices.length,
      fetchedAt: Date.now(),
    };

    await h.runAsync(
      `INSERT INTO ebay_asks(product_id,sub_type_name,ask_p25,ask_median,sample_n,fetched_at)
       VALUES(?,?,?,?,?,?)
       ON CONFLICT(product_id,sub_type_name) DO UPDATE SET
         ask_p25=excluded.ask_p25, ask_median=excluded.ask_median,
         sample_n=excluded.sample_n, fetched_at=excluded.fetched_at`,
      card.productId,
      subType,
      summary.p25,
      summary.median,
      summary.sampleN,
      summary.fetchedAt
    );
    return summary;
  }
}

function cachedOrNull(cached: any): AskSummary | null {
  if (!cached) return null;
  return {
    p25: cached.ask_p25,
    median: cached.ask_median,
    sampleN: cached.sample_n,
    fetchedAt: cached.fetched_at,
  };
}
