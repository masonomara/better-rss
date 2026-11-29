import {
  APPEARANCES,
  FONT_NAMES,
  FONTS,
  LETTER_SPACINGS,
  LINE_SPACINGS,
  MAX_SIZE,
  MIN_SIZE,
  THEMES,
  type Prefs,
} from '@better-rss/core/prefs.ts';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { track, type AaSetting } from '../lib/analytics.ts';
import { setPrefs, usePrefs } from '../lib/prefs.ts';
import { accent, pressedOpacity, radii, space, tapTarget, themes } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

const THEME_LABELS = { white: 'White', paper: 'Paper', grey: 'Grey', night: 'Night' } as const;
const SPACING_LABELS = { tight: 'Tight', normal: 'Normal', loose: 'Loose' } as const;
const TRACKING_LABELS = { tight: 'Tight', normal: 'Normal', wide: 'Wide' } as const;
const APPEARANCE_LABELS = { light: 'Light', dark: 'Dark', system: 'System' } as const;

function change(setting: AaSetting, patch: Partial<Prefs>): void {
  track('aa_change', { setting });
  setPrefs(patch);
}

function Segments<T extends string>({
  label,
  values,
  names,
  value,
  onChange,
}: {
  label: string;
  values: readonly T[];
  names: Record<T, string>;
  value: T;
  onChange: (next: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.segmentGroup}>
      <Text style={[styles.groupLabel, { color: theme.textMedium }]}>{label}</Text>
      <View style={[styles.segments, { backgroundColor: theme.surfaceOne }]}>
        {values.map((candidate) => {
          const active = candidate === value;
          return (
            <Pressable
              key={candidate}
              accessibilityRole="button"
              accessibilityLabel={`${label} ${names[candidate]}`}
              accessibilityState={{ selected: active }}
              onPress={() => onChange(candidate)}
              style={[styles.segment, active ? { backgroundColor: theme.background } : null]}
            >
              <Text style={[styles.segmentLabel, { color: theme.textHigh, fontWeight: active ? '600' : '400' }]}>{names[candidate]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function AppearanceScreen() {
  const theme = useTheme();
  const prefs = usePrefs();
  const dark = prefs.appearance === 'dark';

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <View style={styles.sizes}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Smaller text"
          disabled={prefs.text_size <= MIN_SIZE}
          onPress={() => change('size', { text_size: prefs.text_size - 1 })}
          style={({ pressed }) => [styles.size, { backgroundColor: theme.surfaceOne }, pressed ? { opacity: pressedOpacity } : null]}
        >
          <Text style={[styles.smallA, { color: prefs.text_size <= MIN_SIZE ? theme.textLow : theme.textHigh }]}>A</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Larger text"
          disabled={prefs.text_size >= MAX_SIZE}
          onPress={() => change('size', { text_size: prefs.text_size + 1 })}
          style={({ pressed }) => [styles.size, { backgroundColor: theme.surfaceOne }, pressed ? { opacity: pressedOpacity } : null]}
        >
          <Text style={[styles.largeA, { color: prefs.text_size >= MAX_SIZE ? theme.textLow : theme.textHigh }]}>A</Text>
        </Pressable>
      </View>

      <View style={[styles.swatches, dark ? styles.dim : null]}>
        {THEMES.map((name) => {
          const palette = themes[name];
          const active = dark ? name === 'night' : prefs.theme === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityLabel={`${THEME_LABELS[name]} theme`}
              accessibilityState={{ selected: active }}
              disabled={dark}
              onPress={() => change('theme', { theme: name })}
              style={[styles.swatch, { backgroundColor: palette.background, borderColor: active ? accent : palette.border }]}
            >
              <Text style={[styles.swatchLabel, { color: palette.textHigh }]}>Aa</Text>
              <Text style={[styles.swatchName, { color: palette.textMedium }]}>{THEME_LABELS[name]}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.fonts}>
        {FONT_NAMES.map((name) => {
          const active = prefs.font === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityLabel={FONTS[name].label}
              accessibilityState={{ selected: active }}
              onPress={() => change('font', { font: name })}
              style={({ pressed }) => [styles.fontRow, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
            >
              <Text style={[styles.fontName, { color: theme.textHigh, fontFamily: FONTS[name].native }]}>{FONTS[name].label}</Text>
              {active ? <Text style={{ color: accent, fontSize: 17 }}>✓</Text> : null}
            </Pressable>
          );
        })}
      </View>

      <Segments
        label="Line spacing"
        values={LINE_SPACINGS}
        names={SPACING_LABELS}
        value={prefs.line_spacing}
        onChange={(next) => change('line', { line_spacing: next })}
      />
      <Segments
        label="Letter spacing"
        values={LETTER_SPACINGS}
        names={TRACKING_LABELS}
        value={prefs.letter_spacing}
        onChange={(next) => change('letters', { letter_spacing: next })}
      />
      <Segments
        label="Appearance"
        values={APPEARANCES}
        names={APPEARANCE_LABELS}
        value={prefs.appearance}
        onChange={(next) => change('appearance', { appearance: next })}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.l, paddingTop: space.xl, gap: space.l },
  sizes: { flexDirection: 'row', gap: space.m },
  size: { flex: 1, minHeight: tapTarget + space.s, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center' },
  smallA: { fontSize: 16, fontWeight: '600' },
  largeA: { fontSize: 26, fontWeight: '600' },
  swatches: { flexDirection: 'row', gap: space.s },
  dim: { opacity: 0.5 },
  swatch: { flex: 1, borderRadius: radii.card, borderWidth: 2, paddingVertical: space.m, alignItems: 'center', gap: 2 },
  swatchLabel: { fontSize: 22, fontWeight: '600' },
  swatchName: { fontSize: 12 },
  fonts: { borderRadius: radii.card, overflow: 'hidden' },
  fontRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: tapTarget,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fontName: { fontSize: 19 },
  segmentGroup: { gap: space.s },
  groupLabel: { fontSize: 13, fontWeight: '600' },
  segments: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segment: { flex: 1, minHeight: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentLabel: { fontSize: 15 },
});
