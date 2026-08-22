/**
 * Design tokens — see DESIGN.md.
 * Extracted from approved /design-shotgun variant C, "One-Hand Kiosk".
 *
 * The premise: the operator's other hand is holding cards. Target size beats
 * information density; legibility at arm's length beats elegance.
 */

export const color = {
  ink: '#0A0A0A',
  bg: '#FFFFFF',
  surface: '#F4F4F4',
  muted: '#8A8A8A',
  label: '#9A9A9A',
  ghost: '#BDBDBD',
  rule: '#EDEDED',
  danger: '#B3261E',
  onInk: '#FFFFFF',
} as const;

/** Platform sans. No web fonts — this screen must appear instantly. */
export const font = {
  sans: undefined as undefined, // RN default: Roboto on Android, SF on iOS
} as const;

export const type = {
  priceDisplay: { fontSize: 76, fontWeight: '700', letterSpacing: -3.8 },
  yourPrice: { fontSize: 52, fontWeight: '700', letterSpacing: -2.3 },
  cardName: { fontSize: 38, fontWeight: '700', letterSpacing: -1.3 },
  sectionValue: { fontSize: 19, fontWeight: '700', letterSpacing: -0.2 },
  button: { fontSize: 19, fontWeight: '700', letterSpacing: -0.2 },
  chip: { fontSize: 16, fontWeight: '600', letterSpacing: 0 },
  body: { fontSize: 15, fontWeight: '400', letterSpacing: 0 },
  label: { fontSize: 13, fontWeight: '400', letterSpacing: 0.3 },
} as const;

export const space = {
  gutter: 26,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 26,
  xxl: 30,
} as const;

export const radius = {
  chip: 12,
  button: 16,
  pill: 20,
  art: 8,
} as const;

/**
 * Touch targets. Deliberately over the 44px floor — this is thumb-operated
 * while holding cardboard.
 */
export const touch = {
  chipPadV: 19, // ~54px tall
  buttonPadV: 23, // ~65px tall
} as const;
