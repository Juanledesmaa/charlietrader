# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install

# Android — JDK 17 is REQUIRED (see Toolchain below)
export JAVA_HOME=$HOME/.jdks/jdk-17.0.20.1+1/Contents/Home
npx expo run:android                    # dev build + install + Metro
npx expo run:android --variant release  # sideloadable APK, no EAS quota

npx tsc --noEmit                        # typecheck (src/__tests__ is excluded)
npx expo prebuild --platform android --clean   # regenerate android/

# Tests — Node 24 strips types natively, no jest/babel/ts-node
node --test src/__tests__/pricing.test.ts
node --test src/__tests__/               # all
```

Test files import with explicit `.ts` extensions (`from '../pricing.ts'`) because Node's
ESM resolver requires them; app source stays extensionless for Metro. `tsconfig.json` sets
`allowImportingTsExtensions` and excludes `src/__tests__` (it needs `@types/node`, which is
not installed).

## Toolchain gotchas

- **JDK 17, not 24.** Gradle 9.3.1 tolerates 24, but AGP's jlink step fails with
  `Failed to transform core-for-system-modules.jar` / `:androidJdkImage`. A user-local
  Temurin lives at `~/.jdks/jdk-17.0.20.1+1`. `/usr/libexec/java_home -v 17` is misleading —
  it falls back to the nearest JDK instead of failing, so check `java_home -V` output.
- **`android/` is build output** — gitignored, and `expo prebuild` clears it by default.
  All native config goes in `app.json` plugins, never hand-edited files.
- **Editing source during a long catalog sync kills it.** Fast Refresh remounts the app and
  resets the zustand store. Sync is not resumable.
- **`react-native-reanimated` + `react-native-worklets` are required by `expo-dev-client`'s
  dev menu**, not by app code. `babel.config.js` must keep `react-native-worklets/plugin`
  last.
- Interrupting a Gradle build can corrupt `android/.gradle` (lock/executionHistory) or leave
  a partial NDK download. Fix: `./android/gradlew --stop`, `pkill -9 -f GradleDaemon`,
  `rm -rf android/.gradle`.

## Architecture

Offline-first Android app: scan a Pokémon card, price it against TCGplayer + eBay, save to
inventory, print a tag. Single operator, **no backend** — the eBay secret sits in the device
keystore and the APK is sideloaded to one phone. That assumption breaks if the APK is shared.

### The provider seam

Every external dependency is behind an interface in `src/providers/types.ts`:
`CardCatalog`, `PriceProvider`, `CompsProvider`, `CardRecognizer`, `LabelPrinter`.
Concrete implementations are wired once at the top of `src/store.ts`. Swapping TCGCSV for a
paid API, or moving to a backend, means one new implementation — do not reach around these.

### Why the catalog is bulk-synced

TCGCSV has **no per-card search endpoint** — only `/categories`, `/{cat}/groups`,
`/{cat}/{grp}/products`, `/{cat}/{grp}/prices`. You cannot ask what one card is worth; you
download whole sets. That forces the full local catalog, which is what makes the app work
offline at a card show. TCGCSV also requires a custom User-Agent, ~100ms request pacing, and
under 10k requests/24h — all honored in `src/providers/tcgcsv.ts`. Don't remove the pacing.

### Rules that are easy to break

**`subType` is mandatory.** A collector number identifies a *product*, not a *printing*. One
number carries Normal / Holofoil / Reverse Holofoil rows with prices differing 2–4×. Every
price path is keyed `(productId, subType)`. Hardcoding `'Normal'` silently misprices exactly
the high-value inventory. `defaultSubType()` in `src/pricing.ts` guesses from rarity; the UI
must always offer a variant chip when more than one printing has a price.

**Never parse collector numbers into components.** Match `number_norm` against the catalog's
own value by string equality. A naive `(\d{1,3})/(\d{1,3})` pattern misses ~10.9% of the
catalog. Measured against the full on-device catalog (27,805 numbered cards): the shipped
patterns match **99.74%**, the naive one **89.06%**. It dies on every Trainer Gallery
(`TG01/TG30`), Galarian Gallery (`GG19/GG70`), both Shiny Vaults, alternate-art suffixes
(`074a/147`), and bare promos (`001`, `SWSH284`, `BW50`). Extraction lives in
`src/cardNumber.ts` (pure, no native imports, so it's testable). The ~72 still unmatched are
single-character numbers (`A/28`) — left alone on purpose, since matching a bare letter
would fire on OCR noise far more often than it would find a card.

**eBay returns asks, not sold prices.** Marketplace Insights is restricted to existing
developers and the Finding API is decommissioned, so `CompsProvider` gives active-listing
asks only. Asks run 20–40% above sold price (2–3× on illiquid cards) because overpriced
cards accumulate unsold. UI rules, non-negotiable: TCGplayer market is the display number;
eBay is labeled **"eBay lowest ask"** (25th percentile, never median); the blend is labeled
**"asks-based estimate"**. Never render an eBay figure at display size, and never use the
words "value" or "worth" for it.

**Condition is arithmetic, not data.** The free stack has no per-condition pricing.
Market price is effectively Near Mint; NM/LP/MP/HP/DMG multipliers are operator-configured
in Settings and applied in `suggestPrice()`.

### OCR: still image, not video

A card is 88mm tall and ML Kit's floor is 16×16px per character. At 1080p the collector
number's digit width falls below that floor; a full-resolution still gives ~39 px/mm. So the
app captures with `takePictureAsync({ quality: 1 })` and never uses frame processors — which
is why `react-native-vision-camera` and its Nitro stack are deliberately absent.
`MlKitRecognizer` filters OCR blocks by bounding-box Y instead of cropping the file, so no
image-manipulation dependency is needed. Expect 80–90% first-try on modern cards; the manual
picker is a primary path, not an error path.

### Navigation

No `expo-router` — four screens in a linear flow, switched by state in `App.tsx`. Router 57
dropped React Navigation and would pull reanimated/worklets/gesture-handler in as app
dependencies. The status bar is translucent for the full-bleed camera, so non-camera screens
pad themselves with `StatusBar.currentHeight`.

### Data model

`src/db/schema.ts`. TCGCSV's `/products` has **no `printedTotal` field**, and `Number` /
`Rarity` are nested in an `extendedData` array — the sync flattens them. FTS5 is enabled via
the `expo-sqlite` config plugin and rebuilt once after a bulk upsert rather than maintained
by triggers.

## Design

`DESIGN.md` holds the token set, from `/design-shotgun` variant C ("One-Hand Kiosk"). The
premise: the operator's other hand holds cards, so target size beats information density.
Monochrome, no shadows, selection shown by fill inversion. Prices use tabular numerals
wherever they stack.

`docs/designs/charlietrader-mvp.md` is the decision record — premises with evidence,
rejected approaches, ranked risks, and the costed growth path to paid APIs (JustTCG,
Scrydex, Ximilar, Apify) if the free stack stops being enough.
