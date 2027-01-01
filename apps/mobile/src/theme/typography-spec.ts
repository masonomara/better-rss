// Apple Human Interface Guidelines — iOS Dynamic Type typography specification (Large / Default size category).
// Reference: https://developer.apple.com/design/human-interface-guidelines/typography

export const MIN_LEGIBLE_SIZE = 11;

export const clampLegibleSize = (size: number): number => Math.max(MIN_LEGIBLE_SIZE, Math.round(size));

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

export type TextRoleSpec = {
  /** Point size at the default Dynamic Type category (Large). */
  fontSize: number;
  /** Standard leading (line height) in points at Large. */
  lineHeight: number;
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
};

export const TYPOGRAPHY_SPEC: Record<TextRole, TextRoleSpec> = {
  largeTitle: {
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '400',
    emphasizedWeight: '700',
    tracking: 0.4,
  },
  title1: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '400',
    emphasizedWeight: '700',
    tracking: 0.38,
  },
  title2: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '400',
    emphasizedWeight: '700',
    tracking: -0.26,
  },
  title3: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.45,
  },
  headline: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    emphasizedWeight: '600',
    tracking: -0.43,
  },
  body: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.43,
  },
  callout: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.31,
  },
  subheadline: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.23,
  },
  footnote: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: -0.08,
  },
  caption1: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: 0,
  },
  caption2: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '400',
    emphasizedWeight: '600',
    tracking: 0.06,
  },
};

export type RoleStyleOptions = {
  emphasized?: boolean;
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
  const metrics: ResolvedRoleMetrics = {
    fontSize: spec.fontSize,
    lineHeight: spec.lineHeight,
    fontWeight: options.emphasized ? spec.emphasizedWeight : spec.fontWeight,
  };
  if (options.includeTracking && spec.tracking !== 0) {
    metrics.letterSpacing = spec.tracking;
  }
  return metrics;
}

type ScaledRole = Omit<ResolvedRoleMetrics, 'letterSpacing'>;

/**
 * Scales an Apple HIG text role proportionally to the user's chosen reader body size
 * (exact HIG Large-default numbers at 17pt, clamped to >= MIN_LEGIBLE_SIZE).
 */
function scaleRoleForBody(role: TextRole, bodySize: number, emphasized = false): ScaledRole {
  const spec = TYPOGRAPHY_SPEC[role];
  const ratio = bodySize / TYPOGRAPHY_SPEC.body.fontSize;
  const fontSize = clampLegibleSize(spec.fontSize * ratio);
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
