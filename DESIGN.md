# Charlietrader — Design System

Extracted from approved `/design-shotgun` variant **C, "One-Hand Kiosk"** (2026-08-22).
Mockups: `~/.gstack/projects/Juanledesmaa-charlietrader/designs/card-result-20260822/`

## The premise

The operator's other hand is holding cards. Every design decision follows from that:
**target size beats information density, and legibility at arm's length beats elegance.**
This is a tool used standing up, at a folding table, in bad light, 200 times an hour.

## Palette

Monochrome plus nothing. No brand color, no accent, no gradient. The only chromatic
element on screen is the card art itself, which is exactly what should draw the eye.

| Token | Value | Use |
|---|---|---|
| `ink` | `#0A0A0A` | Text, selected states, primary button fill |
| `bg` | `#FFFFFF` | Page |
| `surface` | `#F4F4F4` | Unselected condition chips, inert fills |
| `muted` | `#8A8A8A` | Secondary values (eBay ask, estimate) |
| `label` | `#9A9A9A` | Field labels, counters, meta |
| `ghost` | `#BDBDBD` | Currency symbols, disabled |
| `rule` | `#EDEDED` | Progress track, hairlines |
| `danger` | `#B3261E` | Destructive only. Never decorative. |

Dark mode is **not** shipping in v1. A card show floor is bright; white ground with
black type is the higher-contrast choice there, and a single committed look is one
less thing to get wrong.

## Type

Stack: `Helvetica Neue, Inter, system-ui, sans-serif` — the platform sans on Android
is Roboto, which shares the same tight-grotesk character. No web fonts, no download,
no FOUT on a screen that must appear instantly.

| Role | Size | Weight | Tracking |
|---|---|---|---|
| Price display | 76 | 700 | -0.05em |
| Your price | 52 | 700 | -0.045em |
| Card name | 38 | 700 | -0.035em |
| Section value | 19 | 700 | -0.01em |
| Button | 19 | 700 | -0.01em |
| Condition chip | 16 | 600 | 0 |
| Body / set line | 15 | 400 | 0 |
| Label / meta | 13 | 400 | 0.02em |

Currency symbols are set at roughly half the numeral size, `ghost` colored, and
superscripted. The number is the content; the `$` is punctuation.

**Numerals must be tabular** wherever prices stack or repeat (the batch review list
above all). A column of prices you can scan without reading each one is the entire
reason the review list works.

## Space

- Horizontal gutter: **26px**, constant. Nothing is inset differently.
- Vertical rhythm: 4px base. Section gaps 26–30px. Related items 12–16px.
- Touch targets: condition chips **19px** vertical padding (≈54px tall), primary
  button **23px** (≈65px tall). Both comfortably over the 44px floor, deliberately —
  this is thumb-operated while holding cardboard.

## Shape

- Condition chip: `borderRadius 12`
- Primary button: `borderRadius 16`
- Variant / foil pill: `borderRadius 20`
- Card art: `borderRadius 8`

No shadows. No borders on filled surfaces. Selection is communicated by **fill
inversion** (ink background, white text), never by outline or tint — it reads
correctly at a glance and in glare.

## Component rules

**Condition selector.** Five chips: NM · LP · MP · HP · DMG. All five ship — the
approved mockup dropped DMG and that was a mockup defect, not a decision. Selected
chip is `ink` fill with white text.

**Variant selector.** Appears only when a product has more than one priced
`sub_type_name`. Renders each variant with its own market price so the correction is
informed and one tap. Same chip treatment as condition.

**Card art.** Always present on a result. The approved mockup dropped it; it comes
back. Confirming the scan matched is the entire reason a result screen exists.

**Price hierarchy — non-negotiable.** TCGplayer market is the display number.
eBay is a secondary line labeled "eBay lowest ask". Never render an eBay-derived
figure at display size, and never use the words "value" or "worth" for it. The two
numbers measure different things and the UI must never imply otherwise.

**Progress.** Bulk mode shows a hairline progress track and an `n / total` counter.
Nothing else competes with it.

## Motion

Effectively none. Screen transitions are instant. The only permitted animation is a
progress track advancing. In a 200-card session every animation is a tax paid 200
times.
