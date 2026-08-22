/**
 * SQLite schema. FTS5 is on by default via the expo-sqlite config plugin
 * (`enableFTS: true` in app.json).
 *
 * Shape notes forced by the real TCGCSV payload (verified live 2026-08-22):
 *  - `/products` has NO `printedTotal` field.
 *  - `Number` and `Rarity` live inside an `extendedData` array, not top-level.
 *  - A product carries MULTIPLE price rows, one per `subTypeName`. Silver Tempest
 *    (groupId 3170) returns 391 price rows over 253 products.
 */

export const SCHEMA_VERSION = 1;

export const DDL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS sets (
  group_id     INTEGER PRIMARY KEY,
  category_id  INTEGER NOT NULL,
  name         TEXT NOT NULL,
  abbreviation TEXT,
  published_on TEXT,
  synced_at    INTEGER
);

CREATE TABLE IF NOT EXISTS cards (
  product_id     INTEGER PRIMARY KEY,
  group_id       INTEGER NOT NULL REFERENCES sets(group_id),
  name           TEXT NOT NULL,
  clean_name     TEXT,
  -- verbatim catalog value: '4/102', 'TG01/TG30', 'GG19/GG70', '001', 'SWSH284'
  number         TEXT,
  -- uppercased, whitespace stripped. Match against THIS.
  number_norm    TEXT,
  rarity         TEXT,
  image_url      TEXT,
  tcgplayer_url  TEXT
);

CREATE INDEX IF NOT EXISTS idx_cards_number_norm ON cards(number_norm);
CREATE INDEX IF NOT EXISTS idx_cards_group       ON cards(group_id);

-- external-content FTS over cards; content_rowid maps to product_id
CREATE VIRTUAL TABLE IF NOT EXISTS cards_fts USING fts5(
  name,
  number,
  content='cards',
  content_rowid='product_id',
  tokenize="unicode61 remove_diacritics 2"
);

CREATE TABLE IF NOT EXISTS prices (
  product_id    INTEGER NOT NULL,
  sub_type_name TEXT NOT NULL,
  low           REAL,
  mid           REAL,
  high          REAL,
  market        REAL,
  direct_low    REAL,
  fetched_at    INTEGER NOT NULL,
  PRIMARY KEY (product_id, sub_type_name)
);

CREATE TABLE IF NOT EXISTS ebay_asks (
  product_id    INTEGER NOT NULL,
  sub_type_name TEXT NOT NULL,
  ask_p25       REAL,
  ask_median    REAL,
  sample_n      INTEGER,
  fetched_at    INTEGER NOT NULL,
  PRIMARY KEY (product_id, sub_type_name)
);

CREATE TABLE IF NOT EXISTS inventory (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id     INTEGER NOT NULL REFERENCES cards(product_id),
  sub_type_name  TEXT NOT NULL,
  condition      TEXT NOT NULL,
  qty            INTEGER NOT NULL DEFAULT 1,
  my_price       REAL,
  market_at_add  REAL,
  ask_at_add     REAL,
  photo_uri      TEXT,
  notes          TEXT,
  created_at     INTEGER NOT NULL,
  printed_at     INTEGER
);

CREATE INDEX IF NOT EXISTS idx_inv_created ON inventory(created_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

/**
 * FTS rebuild. Run after a bulk catalog upsert rather than maintaining
 * triggers — a full sync writes ~28k rows and trigger overhead per row is
 * pure waste when we rebuild once at the end.
 */
export const REBUILD_FTS = `INSERT INTO cards_fts(cards_fts) VALUES('rebuild');`;
