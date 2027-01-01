import { Platform, StyleSheet, type TextStyle } from 'react-native';
import { TEXT_ROLES, type TextRole, TYPOGRAPHY_SPEC } from './typography-spec.ts';

// On iOS, SF Pro handles optical tracking natively via CoreText; explicit letterSpacing passes
// NSKernAttributeName which compounds on top of SF Pro's built-in tracking.
const APPLY_EXPLICIT_TRACKING = Platform.OS !== 'ios';

/** A HIG text role as a React Native style. */
export function typeStyle(role: TextRole, { emphasized = false, tabular = false } = {}): TextStyle {
  const spec = TYPOGRAPHY_SPEC[role];
  const tracking: TextStyle = APPLY_EXPLICIT_TRACKING && spec.tracking !== 0 ? { letterSpacing: spec.tracking } : {};
  const figures: TextStyle = tabular ? { fontVariant: ['tabular-nums'] } : {};
  return {
    fontSize: spec.fontSize,
    lineHeight: spec.lineHeight,
    fontWeight: emphasized ? spec.emphasizedWeight : spec.fontWeight,
    ...tracking,
    ...figures,
  };
}

const buildMap = (emphasized: boolean) =>
  StyleSheet.create(
    Object.fromEntries(TEXT_ROLES.map((role) => [role, typeStyle(role, { emphasized })])) as Record<
      TextRole,
      TextStyle
    >,
  );

/** Standard Apple HIG text role styles for use in StyleSheets (e.g. TextInput). */
export const typography = buildMap(false);

/** Emphasized Apple HIG text role styles for use in StyleSheets. */
export const typographyEmphasized = buildMap(true);
