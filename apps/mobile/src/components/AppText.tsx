import { Text, type TextProps } from 'react-native';
import { accent, danger, onAccent } from '../theme/tokens.ts';
import { typeStyle, typography, typographyEmphasized } from '../theme/typography.ts';
import { MAX_CHROME_FONT_SCALE, type TextRole } from '../theme/typography-spec.ts';
import { useTheme } from '../theme/useTheme.ts';

export type TextTone = 'high' | 'medium' | 'low' | 'accent' | 'onAccent' | 'danger';

export type AppTextProps = Omit<TextProps, 'role'> & {
  role?: TextRole;
  emphasized?: boolean;
  tabular?: boolean;
  /** Cap Dynamic Type scaling on fixed-height chrome (nav bar title, tab bar, badges). */
  chrome?: boolean;
  tone?: TextTone;
};

export function AppText({
  role = 'body',
  emphasized = false,
  tabular = false,
  chrome = false,
  tone,
  maxFontSizeMultiplier,
  style,
  ...props
}: AppTextProps) {
  const theme = useTheme();
  const baseStyle = tabular
    ? typeStyle(role, { emphasized, tabular })
    : (emphasized ? typographyEmphasized : typography)[role];

  const toneColor: Record<TextTone, string> = {
    high: theme.textHigh,
    medium: theme.textMedium,
    low: theme.textLow,
    accent,
    onAccent,
    danger,
  };
  const color = tone ? toneColor[tone] : undefined;

  return (
    <Text
      dynamicTypeRamp={role}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? (chrome ? MAX_CHROME_FONT_SCALE : undefined)}
      {...props}
      style={[baseStyle, color ? { color } : null, style]}
    />
  );
}
