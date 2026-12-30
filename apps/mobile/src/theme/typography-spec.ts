// Apple Human Interface Guidelines — iOS Dynamic Type typography specification (Large / Default size category).
// Reference: https://developer.apple.com/design/human-interface-guidelines/typography

export const MIN_LEGIBLE_SIZE = 11;

// Cap Dynamic Type scaling on fixed-height chrome (inline nav bar titles, tab bar labels, overlay badges)
// so chrome remains legible without clipping or overlapping adjacent controls.
export const MAX_CHROME_FONT_SCALE = 1.35;

// Apple HIG legibility rule: avoid ultralight, thin, and light weights ('100'–'300').
export type HigFontWeight = '400' | '500' | '600' | '700';

export const TEXT_ROLES = [
  'largeTitle',
  'title1',
  'title2',
  'title3',
  'headline',
  'body',
  'callout',
  'subheadline',
  'footnote',
  'caption1',
  'caption2',
] as const;

export type TextRole = (typeof TEXT_ROLES)[number];

export type Leading = 'standard' | 'tight' | 'loose';

export type TextRoleSpec = {
  /** iOS UIFont.TextStyle Dynamic Type ramp for UIFontMetrics scaling. */
  ramp: TextRole;
  /** Point size at the default Dynamic Type category (Large). */
  fontSize: number;
  /** Standard leading (line height) in points at Large. */
  lineHeight: number;
  /** Tight leading (-2pt, floored so lines never collide) for 1–2 line constrained spaces. */
  tightLineHeight: number;
  /** Loose leading (+2pt) for wider columns or longer passages. */
  looseLineHeight: number;
  /** Default font weight at Large. */
  fontWeight: HigFontWeight;
  /** Emphasized weight per Apple HIG iOS Dynamic Type emphasized table. */
  emphasizedWeight: HigFontWeight;
  /**
   * Apple HIG SF Pro tracking in points at Large.
   * On iOS, UIFont.systemFont (SF Pro) applies dynamic optical tracking automatically;
   * applying NSKernAttributeName on top would double-track. Used on non-iOS platforms.
   */
  tracking: number;
  /** Apple HIG SF Pro tracking in em (1/1000 em expressed as decimal) for CSS/design parity. */
  trackingEm: number;
};

export const TYPOGRAPHY_SPEC: Record<TextRole, TextRoleSpec> = {
  largeTitle: {
    ramp: 'largeTitle',
    fontSize: 34,
    lineHeight: 41,
    tightLineHeight: 39,
    looseLineHeight: 43,
    fontWeight: '400',
    emphasizedWeight: '700',
    tracking: 0.4,
    trackingEm: 0.012,
  },
  title1: {
    ramp: 'title1',
    fontSize: 28,
    lineHeight: 34,
    tightLineHeight: 32,
    looseLineHeight: 36,
    fontWeight: '400',
    emphasizedWeight: '700',
    tracking: 0.38,
    trackingEm: 0.014,
  },
  title2: {
    ramp: 'title2',
    fontSize: 22,
    lineHeight: 28,
    tightLineHeight: 26,
    looseLineHeight: 30,
    fontWeight: '400',
    emphasizedWeight: '700',
    tracking: -0.26,
    trackingEm: -0.012,
  },
  title3: {
    ramp: 'title3',
    fontSize: 20,
    lineHeight: 25,
    tightLineHeight: 23,
    looseLineHeight: 27,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.45,
    trackingEm: -0.023,
  },
  headline: {
    ramp: 'headline',
    fontSize: 17,
    lineHeight: 22,
    tightLineHeight: 20,
    looseLineHeight: 24,
    fontWeight: '600',
    emphasizedWeight: '600',
    tracking: -0.43,
    trackingEm: -0.026,
  },
  body: {
    ramp: 'body',
    fontSize: 17,
    lineHeight: 22,
    tightLineHeight: 20,
    looseLineHeight: 24,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.43,
    trackingEm: -0.026,
  },
  callout: {
    ramp: 'callout',
    fontSize: 16,
    lineHeight: 21,
    tightLineHeight: 19,
    looseLineHeight: 23,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.31,
    trackingEm: -0.02,
  },
  subheadline: {
    ramp: 'subheadline',
    fontSize: 15,
    lineHeight: 20,
    tightLineHeight: 18,
    looseLineHeight: 22,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.23,
    trackingEm: -0.016,
  },
  footnote: {
    ramp: 'footnote',
    fontSize: 13,
    lineHeight: 18,
    tightLineHeight: 16,
    looseLineHeight: 20,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.08,
    trackingEm: -0.006,
  },
  caption1: {
    ramp: 'caption1',
    fontSize: 12,
    lineHeight: 16,
    tightLineHeight: 14,
    looseLineHeight: 18,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: 0,
    trackingEm: 0,
  },
  caption2: {
    ramp: 'caption2',
    fontSize: 11,
    lineHeight: 13,
    tightLineHeight: 13,
    looseLineHeight: 15,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: 0.06,
    trackingEm: 0.006,
  },
};

export type RoleStyleOptions = {
  emphasized?: boolean;
  leading?: Leading;
  includeTracking?: boolean;
};

export type ResolvedRoleMetrics = {
  fontSize: number;
  lineHeight: number;
  fontWeight: HigFontWeight;
  letterSpacing?: number;
};

export function resolveRoleMetrics(role: TextRole, options: RoleStyleOptions = {}): ResolvedRoleMetrics {
  const spec = TYPOGRAPHY_SPEC[role];
  const lineHeight =
    options.leading === 'tight'
      ? spec.tightLineHeight
      : options.leading === 'loose'
        ? spec.looseLineHeight
        : spec.lineHeight;
  const metrics: ResolvedRoleMetrics = {
    fontSize: spec.fontSize,
    lineHeight,
    fontWeight: options.emphasized ? spec.emphasizedWeight : spec.fontWeight,
  };
  if (options.includeTracking && spec.tracking !== 0) {
    metrics.letterSpacing = spec.tracking;
  }
  return metrics;
}

export type ScaledRole = {
  fontSize: number;
  lineHeight: number;
  fontWeight: HigFontWeight;
};

/**
 * Scales an Apple HIG text role proportionally to the user's chosen reader body size
 * (exact HIG Large-default numbers at 17pt, clamped to >= MIN_LEGIBLE_SIZE).
 */
export function scaleRoleForBody(role: TextRole, bodySize: number, emphasized = false): ScaledRole {
  const spec = TYPOGRAPHY_SPEC[role];
  const ratio = bodySize / TYPOGRAPHY_SPEC.body.fontSize;
  const fontSize = Math.max(MIN_LEGIBLE_SIZE, Math.round(spec.fontSize * ratio));
  const lineHeight = Math.max(fontSize + 2, Math.round(spec.lineHeight * ratio));
  return {
    fontSize,
    lineHeight,
    fontWeight: emphasized ? spec.emphasizedWeight : spec.fontWeight,
  };
}

export type ReaderTypeScale = {
  h1: ScaledRole;
  h2: ScaledRole;
  h3: ScaledRole;
  h4: ScaledRole;
  meta: ScaledRole;
  caption: ScaledRole;
  codeSize: number;
};

/**
 * Apple HIG typographic scale for Reader HTML articles, anchored to the user's body size.
 * At the default 17pt body size:
 * - Article title (h1): Title 1 Emphasized (28 / 34, Bold)
 * - Section heading (h2): Title 2 Emphasized (22 / 28, Bold)
 * - Subsection heading (h3): Title 3 Emphasized (20 / 25, Semibold)
 * - Minor heading (h4–h6): Headline (17 / 22, Semibold)
 * - Byline / metadata: Footnote (13 / 18, Regular)
 * - Figure captions / fine print: Caption 1 (12 / 16, Regular)
 */
export function readerTypeScale(bodySize: number): ReaderTypeScale {
  return {
    h1: scaleRoleForBody('title1', bodySize, true),
    h2: scaleRoleForBody('title2', bodySize, true),
    h3: scaleRoleForBody('title3', bodySize, true),
    h4: scaleRoleForBody('headline', bodySize, false),
    meta: scaleRoleForBody('footnote', bodySize, false),
    caption: scaleRoleForBody('caption1', bodySize, false),
    codeSize: Math.max(MIN_LEGIBLE_SIZE + 1, Math.round(bodySize * 0.88)),
  };
}

export const clampLegibleSize = (size: number): number => Math.max(MIN_LEGIBLE_SIZE, Math.round(size));
