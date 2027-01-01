import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { type AaSetting, track } from '../lib/analytics.ts';
import { setPrefs, usePrefs } from '../lib/prefs.ts';
import {
  APPEARANCES,
  clampStep,
  FONT_NAMES,
  FONTS,
  MAX_SIZE,
  MAX_STEP,
  MIN_SIZE,
  type Prefs,
  resetTheme,
  THEME_DEFAULTS,
  THEMES,
  themePatch,
} from '../lib/prefs-model.ts';
import { accent, pressedOpacity, radii, space, tapTarget, themes } from '../theme/tokens.ts';
import { useIsDark, useTheme } from '../theme/useTheme.ts';

const THEME_LABELS = {
  original: 'Original',
  quiet: 'Quiet',
  paper: 'Paper',
  bold: 'Bold',
  calm: 'Calm',
  focus: 'Focus',
} as const;
const APPEARANCE_LABELS = { light: 'Light', dark: 'Dark', system: 'Auto' } as const;
const STOPS = Array.from({ length: MAX_STEP + 1 }, (_, step) => step);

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
            <AppText role="subheadline" emphasized={active} tone="high">
              {names[candidate]}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function SwitchRow({ label, value, onChange }: { label: string; value: boolean; onChange: (next: boolean) => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderColor: theme.border }]}>
      <AppText role="body" tone="high">
        {label}
      </AppText>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: accent }} />
    </View>
  );
}

function StepSlider({ label, value, onChange }: { label: string; value: number; onChange: (next: number) => void }) {
  const theme = useTheme();
  const step = (next: number) => {
    const clamped = clampStep(next, value);
    if (clamped !== value) onChange(clamped);
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: MAX_STEP, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => step(nativeEvent.actionName === 'increment' ? value + 1 : value - 1)}
      style={[styles.slider, { borderColor: theme.border }]}
    >
      <AppText role="body" tone="high">
        {label}
      </AppText>
      <View style={styles.track}>
        <View style={[styles.rail, { backgroundColor: theme.border }]} />
        <View style={[styles.rail, styles.filled, { width: `${(value / MAX_STEP) * 100}%` }]} />
        {STOPS.map((stop) => (
          <Pressable key={stop} hitSlop={12} onPress={() => step(stop)} style={styles.stop}>
            <View
              style={[
                styles.dot,
                { backgroundColor: stop <= value ? accent : theme.border },
                stop === value ? styles.thumb : null,
              ]}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function AppearanceScreen() {
  const theme = useTheme();
  const dark = useIsDark();
  const prefs = usePrefs();

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <AppText role="headline" tone="high" accessibilityRole="header" style={styles.title}>
        Themes & Settings
      </AppText>
      <View style={styles.sizes}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Smaller text"
          disabled={prefs.text_size <= MIN_SIZE}
          onPress={() => change('size', { text_size: prefs.text_size - 1 })}
          style={({ pressed }) => [
            styles.size,
            { backgroundColor: theme.surfaceOne },
            pressed ? { opacity: pressedOpacity } : null,
          ]}
        >
          <AppText
            role="callout"
            emphasized
            allowFontScaling={false}
            tone={prefs.text_size <= MIN_SIZE ? 'low' : 'high'}
          >
            A
          </AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Larger text"
          disabled={prefs.text_size >= MAX_SIZE}
          onPress={() => change('size', { text_size: prefs.text_size + 1 })}
          style={({ pressed }) => [
            styles.size,
            { backgroundColor: theme.surfaceOne },
            pressed ? { opacity: pressedOpacity } : null,
          ]}
        >
          <AppText
            role="title1"
            emphasized
            allowFontScaling={false}
            tone={prefs.text_size >= MAX_SIZE ? 'low' : 'high'}
          >
            A
          </AppText>
        </Pressable>
      </View>

      <Segments
        label="Appearance"
        values={APPEARANCES}
        names={APPEARANCE_LABELS}
        value={prefs.appearance}
        onChange={(next) => change('appearance', { appearance: next })}
      />

      <View style={styles.tiles}>
        {THEMES.map((name) => {
          const palette = themes[name][dark ? 'dark' : 'light'];
          const preset = THEME_DEFAULTS[name];
          const active = prefs.theme === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityLabel={`${THEME_LABELS[name]} theme`}
              accessibilityState={{ selected: active }}
              onPress={() => change('theme', themePatch(name))}
              style={[
                styles.tile,
                { backgroundColor: palette.background, borderColor: active ? accent : palette.border },
              ]}
            >
              <AppText
                role="title1"
                emphasized={preset.bold}
                allowFontScaling={false}
                style={{ color: palette.textHigh, fontFamily: FONTS[preset.font].native }}
              >
                Aa
              </AppText>
              <AppText role="caption1" style={{ color: palette.textMedium }}>
                {THEME_LABELS[name]}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <AppText role="footnote" emphasized tone="medium" accessibilityRole="header" style={styles.heading}>
        Customize Theme
      </AppText>
      <View style={styles.group}>
        {FONT_NAMES.map((name) => {
          const active = prefs.font === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityLabel={FONTS[name].label}
              accessibilityState={{ selected: active }}
              onPress={() => change('font', { font: name })}
              style={({ pressed }) => [
                styles.row,
                { borderColor: theme.border },
                pressed ? { opacity: pressedOpacity } : null,
              ]}
            >
              <AppText role="title3" tone="high" style={{ fontFamily: FONTS[name].native }}>
                {FONTS[name].label}
              </AppText>
              {active ? (
                <AppText role="headline" tone="accent" accessibilityElementsHidden importantForAccessibility="no">
                  ✓
                </AppText>
              ) : null}
            </Pressable>
          );
        })}
        <SwitchRow label="Bold Text" value={prefs.bold} onChange={(bold) => change('bold', { bold })} />
      </View>

      <View style={styles.group}>
        <SwitchRow
          label="Accessibility & Layout Options"
          value={prefs.customize}
          onChange={(customize) => change('customize', { customize })}
        />
        {prefs.customize ? (
          <>
            <StepSlider
              label="Line Spacing"
              value={prefs.line_spacing}
              onChange={(line_spacing) => change('line', { line_spacing })}
            />
            <StepSlider
              label="Character Spacing"
              value={prefs.letter_spacing}
              onChange={(letter_spacing) => change('letters', { letter_spacing })}
            />
            <StepSlider
              label="Word Spacing"
              value={prefs.word_spacing}
              onChange={(word_spacing) => change('words', { word_spacing })}
            />
            <StepSlider label="Margins" value={prefs.margins} onChange={(margins) => change('margins', { margins })} />
            <SwitchRow
              label="Justify Text"
              value={prefs.justify}
              onChange={(justify) => change('justify', { justify })}
            />
          </>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Reset Theme"
        onPress={() => change('reset', resetTheme(prefs.theme))}
        style={({ pressed }) => [styles.reset, pressed ? { opacity: pressedOpacity } : null]}
      >
        <AppText role="headline" tone="accent">
          Reset Theme
        </AppText>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.l, paddingTop: space.xl, gap: space.l },
  title: { textAlign: 'center' },
  sizes: { flexDirection: 'row', gap: space.m },
  size: {
    flex: 1,
    minHeight: tapTarget + space.s,
    borderRadius: radii.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segments: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segment: { flex: 1, minHeight: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.s },
  tile: {
    width: '31.5%',
    borderRadius: radii.card,
    borderWidth: 2,
    paddingVertical: space.m,
    alignItems: 'center',
    gap: 2,
  },
  heading: { marginBottom: -space.s },
  group: { borderRadius: radii.card, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: tapTarget,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  slider: { paddingVertical: space.s, gap: space.s, borderBottomWidth: StyleSheet.hairlineWidth },
  track: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: tapTarget },
  rail: { position: 'absolute', left: 6, right: 6, height: 2, borderRadius: 1 },
  filled: { right: undefined, backgroundColor: accent },
  stop: { width: 12, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  thumb: { width: 22, height: 22, borderRadius: 11 },
  reset: { minHeight: tapTarget, alignItems: 'center', justifyContent: 'center' },
});
