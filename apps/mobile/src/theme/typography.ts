import { Platform, StyleSheet, type TextStyle } from 'react-native';
import {
  MAX_CHROME_FONT_SCALE,
  TEXT_ROLES,
  TYPOGRAPHY_SPEC,
  clampLegibleSize,
  resolveRoleMetrics,
  type Leading,
  type TextRole,
} from './typography-spec.ts';

export { MAX_CHROME_FONT_SCALE, clampLegibleSize, type Leading, type TextRole };

export type TypeStyleOptions = {
  emphasized?: boolean;
  leading?: Leading;
  tabular?: boolean;
};

// On iOS, SF Pro handles optical tracking natively via CoreText; explicit letterSpacing passes
// NSKernAttributeName which compounds on top of SF Pro's built-in tracking.
const APPLY_EXPLICIT_TRACKING = Platform.OS !== 'ios';

export function typeStyle(role: TextRole, options: TypeStyleOptions = {}): TextStyle {
  const metrics = resolveRoleMetrics(role, {
    emphasized: options.emphasized,
    leading: options.leading,
    includeTracking: APPLY_EXPLICIT_TRACKING,
  });
  return options.tabular ? { ...metrics, fontVariant: ['tabular-nums'] } : metrics;
}

const buildMap = (emphasized: boolean) =>
  StyleSheet.create(
    Object.fromEntries(TEXT_ROLES.map((role) => [role, typeStyle(role, { emphasized })])) as Record<TextRole, TextStyle>,
  );

/** Standard Apple HIG text role styles for use in StyleSheets (e.g. TextInput). */
export const typography = buildMap(false);

/** Emphasized Apple HIG text role styles for use in StyleSheets. */
export const typographyEmphasized = buildMap(true);

/** Dynamic Type ramp prop value for React Native iOS <Text dynamicTypeRamp={...} />. */
export const dynamicTypeRamp = (role: TextRole): TextRole => TYPOGRAPHY_SPEC[role].ramp;
