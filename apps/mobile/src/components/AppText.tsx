import { Text, type TextProps } from 'react-native';
import { accent, danger, onAccent } from '../theme/tokens.ts';
import {
  MAX_CHROME_FONT_SCALE,
  dynamicTypeRamp,
  typeStyle,
  typography,
  typographyEmphasized,
  type Leading,
  type TextRole,
} from '../theme/typography.ts';
import { useTheme } from '../theme/useTheme.ts';

export type TextTone = 'high' | 'medium' | 'low' | 'accent' | 'onAccent' | 'danger';

export type AppTextProps = Omit<TextProps, 'role'> & {
  role?: TextRole;
  emphasized?: boolean;
  leading?: Leading;
  tabular?: boolean;
  /** Cap Dynamic Type scaling on fixed-height chrome (nav bar title, tab bar, badges). */
  chrome?: boolean;
  tone?: TextTone;
};

export function AppText({
  role = 'body',
  emphasized = false,
  leading = 'standard',
  tabular = false,
  chrome = false,
  tone,
  maxFontSizeMultiplier,
  style,
  ...props
}: AppTextProps) {
  const theme = useTheme();
  const baseStyle =
    leading === 'standard' && !tabular
      ? (emphasized ? typographyEmphasized : typography)[role]
      : typeStyle(role, { emphasized, leading, tabular });

  const color =
    tone === 'high'
      ? theme.textHigh
      : tone === 'medium'
        ? theme.textMedium
        : tone === 'low'
          ? theme.textLow
          : tone === 'accent'
            ? accent
            : tone === 'onAccent'
              ? onAccent
              : tone === 'danger'
                ? danger
                : undefined;

  return (
    <Text
      dynamicTypeRamp={dynamicTypeRamp(role)}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? (chrome ? MAX_CHROME_FONT_SCALE : undefined)}
      {...props}
      style={[baseStyle, color ? { color } : null, style]}
    />
  );
}

/** Standard iOS list-row disclosure chevron, hidden from VoiceOver to avoid redundant announcements. */
export function Disclosure() {
  return (
    <AppText role="headline" tone="low" chrome accessibilityElementsHidden importantForAccessibility="no">
      ›
    </AppText>
  );
}
