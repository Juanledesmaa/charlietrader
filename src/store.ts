import { create } from 'zustand';
import { db, getSetting, setSetting } from './db';
import { TcgCsvCatalog, TcgCsvPrices } from './providers/tcgcsv';
import { EbayComps } from './providers/ebay';
import { MlKitRecognizer } from './providers/recognizer';
import { ShareSheetPrinter } from './providers/labelPrinter';
import { DEFAULT_CONDITION_MULTIPLIERS, DEFAULT_PRICE_RULE, defaultSubType, suggestPrice } from './pricing';
import type {
  AskSummary,
  Card,
  CardMatch,
  Condition,
  ConditionMultipliers,
  InventoryItem,
  PricePoint,
  PriceRule,
  SubType,
} from './types';

/** Wire the concrete providers once. Swapping any of them is a one-line change. */
export const catalog = new TcgCsvCatalog();
export const prices = new TcgCsvPrices();
export const comps = new EbayComps();
export const recognizer = new MlKitRecognizer(catalog);
export const printer = new ShareSheetPrinter();

export type Mode = 'bulk' | 'single';

/** One captured photo working its way through the pipeline. */
export interface ScanItem {
  id: string;
  photoUri: string;
  photoHeight?: number;
  status: 'queued' | 'recognizing' | 'matched' | 'unmatched' | 'error';
  candidates: CardMatch[];
  rawText?: string;
  /** Operator's confirmed selection. */
  card?: Card;
  variants: SubType[];
  subType?: SubType;
  condition: Condition;
  price?: PricePoint | null;
  ask?: AskSummary | null;
  myPrice?: number | null;
  saved?: boolean;
  error?: string;
}

interface State {
  mode: Mode;
  multipliers: ConditionMultipliers;
  rule: PriceRule;
  queue: ScanItem[];
  syncing: boolean;
  syncProgress: { done: number; total: number } | null;
  catalogEmpty: boolean;

  init(): Promise<void>;
  setMode(m: Mode): void;
  enqueue(photoUri: string, photoHeight?: number): string;
  resolve(id: string): Promise<void>;
  choose(id: string, card: Card): Promise<void>;
  setSubType(id: string, s: SubType): Promise<void>;
  setCondition(id: string, c: Condition): Promise<void>;
  setMyPrice(id: string, v: number | null): void;
  save(id: string): Promise<number | null>;
  discard(id: string): void;
  clearSaved(): void;
  syncCatalog(): Promise<void>;
  refreshPrices(): Promise<void>;
  saveSettings(m: ConditionMultipliers, r: PriceRule): Promise<void>;
}

let seq = 0;

export const useStore = create<State>((set, get) => ({
  mode: 'bulk',
  multipliers: DEFAULT_CONDITION_MULTIPLIERS,
  rule: DEFAULT_PRICE_RULE,
  queue: [],
  syncing: false,
  syncProgress: null,
  catalogEmpty: true,

  async init() {
    await db();
    const [m, r, empty] = await Promise.all([
      getSetting('condition_multipliers', DEFAULT_CONDITION_MULTIPLIERS),
      getSetting('price_rule', DEFAULT_PRICE_RULE),
      catalog.isEmpty(),
    ]);
    set({ multipliers: m, rule: r, catalogEmpty: empty });
  },

  setMode(mode) {
    set({ mode });
  },

  enqueue(photoUri, photoHeight) {
    const id = `s${++seq}`;
    set((s) => ({
      queue: [
        ...s.queue,
        { id, photoUri, photoHeight, status: 'queued', candidates: [], variants: [], condition: 'NM' },
      ],
    }));
    // Fire and forget: the operator keeps shooting while this resolves.
    void get().resolve(id);
    return id;
  },

  async resolve(id) {
    const patch = (p: Partial<ScanItem>) =>
      set((s) => ({ queue: s.queue.map((q) => (q.id === id ? { ...q, ...p } : q)) }));

    const item = get().queue.find((q) => q.id === id);
    if (!item) return;
    patch({ status: 'recognizing' });

    try {
      const res = await recognizer.recognize(item.photoUri, item.photoHeight);
      if (!res.candidates.length) {
        patch({ status: 'unmatched', candidates: [], rawText: res.rawText });
        return;
      }
      patch({ status: 'matched', candidates: res.candidates, rawText: res.rawText });
      await get().choose(id, res.candidates[0].card);
    } catch (e) {
      patch({ status: 'error', error: String(e) });
    }
  },

  async choose(id, card) {
    const patch = (p: Partial<ScanItem>) =>
      set((s) => ({ queue: s.queue.map((q) => (q.id === id ? { ...q, ...p } : q)) }));

    const variants = await catalog.variantsFor(card.productId);
    const subType = defaultSubType(variants, card.rarity) ?? 'Normal';
    patch({ card, variants, subType, status: 'matched' });
    await applyPricing(id, set, get, card, subType);
  },

  async setSubType(id, subType) {
    const item = get().queue.find((q) => q.id === id);
    if (!item?.card) return;
    set((s) => ({ queue: s.queue.map((q) => (q.id === id ? { ...q, subType } : q)) }));
    await applyPricing(id, set, get, item.card, subType);
  },

  async setCondition(id, condition) {
    const item = get().queue.find((q) => q.id === id);
    if (!item) return;
    set((s) => ({ queue: s.queue.map((q) => (q.id === id ? { ...q, condition } : q)) }));
    if (item.card && item.subType) {
      await applyPricing(id, set, get, item.card, item.subType, condition);
    }
  },

  setMyPrice(id, v) {
    set((s) => ({ queue: s.queue.map((q) => (q.id === id ? { ...q, myPrice: v } : q)) }));
  },

  async save(id) {
    const item = get().queue.find((q) => q.id === id);
    if (!item?.card || !item.subType) return null;
    const h = await db();
    const res = await h.runAsync(
      `INSERT INTO inventory
         (product_id,sub_type_name,condition,qty,my_price,market_at_add,ask_at_add,photo_uri,created_at)
       VALUES(?,?,?,?,?,?,?,?,?)`,
      item.card.productId,
      item.subType,
      item.condition,
      1,
      item.myPrice ?? null,
      item.price?.market ?? null,
      item.ask?.p25 ?? null,
      item.photoUri,
      Date.now()
    );
    set((s) => ({ queue: s.queue.map((q) => (q.id === id ? { ...q, saved: true } : q)) }));
    return res.lastInsertRowId ?? null;
  },

  discard(id) {
    set((s) => ({ queue: s.queue.filter((q) => q.id !== id) }));
  },

  clearSaved() {
    set((s) => ({ queue: s.queue.filter((q) => !q.saved) }));
  },

  async syncCatalog() {
    set({ syncing: true, syncProgress: { done: 0, total: 0 } });
    try {
      await catalog.sync({ onProgress: (done, total) => set({ syncProgress: { done, total } }) });
      set({ catalogEmpty: await catalog.isEmpty() });
    } finally {
      set({ syncing: false, syncProgress: null });
    }
  },

  async refreshPrices() {
    set({ syncing: true, syncProgress: { done: 0, total: 0 } });
    try {
      await prices.refreshPrices({ onProgress: (done, total) => set({ syncProgress: { done, total } }) });
    } finally {
      set({ syncing: false, syncProgress: null });
    }
  },

  async saveSettings(multipliers, rule) {
    await setSetting('condition_multipliers', multipliers);
    await setSetting('price_rule', rule);
    set({ multipliers, rule });
  },
}));

/**
 * Pull price + ask for the chosen (product, variant) and pre-fill the suggested
 * ask in bulk mode. Single mode leaves the field blank on purpose.
 */
async function applyPricing(
  id: string,
  set: (fn: (s: State) => Partial<State>) => void,
  get: () => State,
  card: Card,
  subType: SubType,
  conditionOverride?: Condition
) {
  const st = get();
  const item = st.queue.find((q) => q.id === id);
  const condition = conditionOverride ?? item?.condition ?? 'NM';

  const price = await prices.getPrice(card.productId, subType);
  const suggested =
    st.mode === 'bulk' ? suggestPrice(price?.market ?? null, condition, st.multipliers, st.rule) : null;

  set((s) => ({
    queue: s.queue.map((q) =>
      q.id === id ? { ...q, price, myPrice: s.mode === 'bulk' ? suggested : q.myPrice ?? null } : q
    ),
  }));

  // eBay is the only network call in the loop and it must never block it.
  comps
    .getAsks(card, subType)
    .then((ask) => set((s) => ({ queue: s.queue.map((q) => (q.id === id ? { ...q, ask } : q)) })))
    .catch(() => {});
}

export async function listInventory(limit = 200): Promise<InventoryItem[]> {
  const h = await db();
  const rows = await h.getAllAsync<any>(
    `SELECT i.*, c.name, c.number, c.image_url, c.rarity, s.name AS set_name
       FROM inventory i
       JOIN cards c ON c.product_id = i.product_id
       JOIN sets  s ON s.group_id  = c.group_id
      ORDER BY i.created_at DESC LIMIT ?`,
    limit
  );
  return rows.map((r) => ({
    id: r.id,
    productId: r.product_id,
    subTypeName: r.sub_type_name,
    condition: r.condition,
    qty: r.qty,
    myPrice: r.my_price,
    marketAtAdd: r.market_at_add,
    askAtAdd: r.ask_at_add,
    photoUri: r.photo_uri,
    notes: r.notes,
    createdAt: r.created_at,
    printedAt: r.printed_at,
    card: {
      productId: r.product_id,
      groupId: 0,
      name: r.name,
      cleanName: r.name,
      number: r.number,
      numberNorm: null,
      rarity: r.rarity,
      imageUrl: r.image_url,
      tcgplayerUrl: null,
      setName: r.set_name,
    },
  }));
}

export async function deleteInventory(id: number): Promise<void> {
  const h = await db();
  await h.runAsync('DELETE FROM inventory WHERE id=?', id);
}

export async function markPrinted(id: number): Promise<void> {
  const h = await db();
  await h.runAsync('UPDATE inventory SET printed_at=? WHERE id=?', Date.now(), id);
}
