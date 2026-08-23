# Charlietrader

Scan a Pokémon card, get its price from TCGplayer and eBay, save it to inventory,
print a price tag. Android, React Native, offline-first.

Built for one card dealer's own bench. Not a product.

## Why it works with no signal

Card show venues have terrible wifi. The entire Pokémon catalog and a daily price
snapshot live on the device, so **scan → price → save never touches the network.**
eBay is the only online call and it degrades to "ask unavailable" instead of blocking.

## The loop

**Bulk mode** — snap cards at roughly a second each without waiting. OCR resolves in
the background. Review happens once, at the end, with prices pre-filled from your rule.

**Single mode** — same screen, blank price field, you type the number.

## What the numbers mean

This matters more than it sounds:

- **Market** — TCGplayer market price. Sold-derived. This is the headline number.
- **eBay lowest ask** — 25th percentile of the cheapest active listings. It is what
  sellers *want*, not what cards *sold* for, and it runs 20–40% high (2–3× on
  illiquid cards) because overpriced cards do not sell and pile up in the active pool.
- **Asks-based estimate** — the blend of the two. Labeled honestly, never as "value".

eBay's sold-price API (Marketplace Insights) is *"restricted and not open to new users
at this time"* per eBay's own docs, and the Finding API was decommissioned in Feb 2025.
Real sold comps are a paid add-on, not a free feature. See `docs/designs/charlietrader-mvp.md`.

## Condition and variant

**Condition** is arithmetic this app performs, not a price it fetches — the free data
has no per-condition pricing. Market price is effectively Near Mint; NM/LP/MP/HP/DMG
multipliers are yours to set in Settings.

**Variant** (Normal / Holofoil / Reverse Holofoil) is fetched, and it is not optional.
A collector number identifies a *product*, not a *printing* — one Silver Tempest number
can carry three prices differing 2–4×. When a card has multiple printings the app shows
a chip per variant with its own market price. Defaulting everything to Normal would
silently misprice exactly the cards worth the most.

## Setup

```bash
npm install
```

Android builds need **JDK 17** (AGP 9's jlink step breaks on 24):

```bash
export JAVA_HOME=$HOME/.jdks/jdk-17.0.20.1+1/Contents/Home
```

Dev build on a connected device:

```bash
npx expo run:android
```

Sideloadable release APK:

```bash
npx expo run:android --variant release
```

### First run

1. Settings → **Sync full catalog**. Pulls all 218 Pokémon sets. Do it once, on wifi.
2. Optional: Settings → eBay keys from developer.ebay.com. Without them you still get
   market price; you just lose the ask column.
3. Settings → tune condition multipliers and your price rule.

Prices go stale daily. Settings → **Refresh prices only** takes about 45 seconds
(measured: 218 requests, 6.9 MB).

## Data sources

| What | Where | Cost |
|---|---|---|
| Catalog + market price | [TCGCSV](https://tcgcsv.com) — public mirror of TCGplayer's own API | free |
| Active asks | eBay Browse API | free, your own keys |
| Card recognition | ML Kit on-device OCR | free |

TCGplayer's official API is closed: *"We are no longer granting new API access at this
time."* TCGCSV is a one-person hobby project with no ToS and no commercial-use grant —
fine for a personal tool, a question to answer before it becomes anything else.

## Architecture

Every external dependency sits behind an interface in `src/providers/types.ts`:
`CardCatalog`, `PriceProvider`, `CompsProvider`, `CardRecognizer`, `LabelPrinter`.
Swapping TCGCSV for a paid API, or moving to a backend, means one new implementation.

```
src/
  theme.ts          design tokens (see DESIGN.md)
  types.ts          domain types
  pricing.ts        condition multipliers, price rule, variant defaulting
  store.ts          zustand + provider wiring
  db/               SQLite schema (FTS5) and access
  providers/        tcgcsv · ebay · recognizer · labelPrinter
  screens/          Scan · Review · Inventory · Settings
```

**No backend.** The eBay secret lives in the device keystore, and the app is
sideloaded to one phone. That assumption breaks the moment the APK is shared —
at which point the backend in Approach C stops being optional.

**No `expo-router`.** Four screens in a linear flow; a state switch in `App.tsx`
beats dragging reanimated + worklets + gesture-handler back in.

## Recognition, honestly

Collector-number OCR on a full-resolution still. Expect **80–90% first-try on modern
cards** — not 95%. The only credible published figure from a mature product with a
local card DB is Delver Lens at ~85%. Foils degrade OCR badly and are, inconveniently,
the high-value inventory.

The manual picker is designed as if it fires every time. When it fires 15% of the time
it feels fast instead of broken.

Number matching is verified against the **complete** on-device catalog — all 218 sets,
27,805 numbered cards: **99.74% matched (72 misses)** versus **89.06% (3,042 misses)**
for a naive `NN/NN` regex, which dies outright on Trainer Galleries (`TG01/TG30`),
Galarian Gallery (`GG19/GG70`), Shiny Vaults, alternate-art suffixes (`074a/147`),
and bare-numbered promos. The 72 remaining are single-character numbers (`A/28`) from a
novelty set, left to the name-search lane deliberately: matching a bare letter would fire
on OCR noise far more often than it would find a card.

## Printing

MVP renders a 400×240px (50×30mm @ 203dpi) tag with Skia and hands it to the share
sheet. Niimbot BLE is post-MVP — the protocol is a 1-bit raster over GATT and
`@mmote/niimbluelib` is transport-pluggable, roughly a 150-LOC shim.

## Docs

- `docs/designs/charlietrader-mvp.md` — the design record: premises, evidence, rejected
  approaches, risks, growth path to paid APIs
- `DESIGN.md` — design system
