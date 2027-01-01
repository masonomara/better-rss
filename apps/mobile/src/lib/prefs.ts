import { useSyncExternalStore } from 'react';
import { createMMKV } from 'react-native-mmkv';
import { track } from './analytics.ts';
import {
  APPEARANCES,
  asPrefs,
  clampSize,
  clampStep,
  DEFAULT_PREFS,
  FONT_NAMES,
  oneOf,
  type Prefs,
  THEMES,
} from './prefs-model.ts';
import { supabase } from './supabase.ts';

const storage = createMMKV({ id: 'prefs' });
const listeners = new Set<() => void>();
const PUSH_DELAY_MS = 1000;
// Phase 3 stored line and letter spacing as strings under their own names, so the numeric steps use new keys.
const STEP_KEYS = {
  line_spacing: 'line_step',
  letter_spacing: 'letter_step',
  word_spacing: 'word_step',
  margins: 'margin_step',
} as const;

function read(): Prefs {
  return {
    text_size: clampSize(storage.getNumber('text_size') ?? DEFAULT_PREFS.text_size),
    theme: oneOf(THEMES, storage.getString('theme'), DEFAULT_PREFS.theme),
    appearance: oneOf(APPEARANCES, storage.getString('appearance'), DEFAULT_PREFS.appearance),
    font: oneOf(FONT_NAMES, storage.getString('font'), DEFAULT_PREFS.font),
    bold: storage.getBoolean('bold') ?? DEFAULT_PREFS.bold,
    customize: storage.getBoolean('customize') ?? DEFAULT_PREFS.customize,
    line_spacing: clampStep(
      storage.getNumber(STEP_KEYS.line_spacing) ?? DEFAULT_PREFS.line_spacing,
      DEFAULT_PREFS.line_spacing,
    ),
    letter_spacing: clampStep(
      storage.getNumber(STEP_KEYS.letter_spacing) ?? DEFAULT_PREFS.letter_spacing,
      DEFAULT_PREFS.letter_spacing,
    ),
    word_spacing: clampStep(
      storage.getNumber(STEP_KEYS.word_spacing) ?? DEFAULT_PREFS.word_spacing,
      DEFAULT_PREFS.word_spacing,
    ),
    margins: clampStep(storage.getNumber(STEP_KEYS.margins) ?? DEFAULT_PREFS.margins, DEFAULT_PREFS.margins),
    justify: storage.getBoolean('justify') ?? DEFAULT_PREFS.justify,
    tag_chips: storage.getBoolean('tag_chips') ?? DEFAULT_PREFS.tag_chips,
    show_shorts: storage.getBoolean('show_shorts') ?? DEFAULT_PREFS.show_shorts,
  };
}

let current = read();
let timer: ReturnType<typeof setTimeout> | null = null;

function write(next: Prefs): void {
  storage.set('text_size', next.text_size);
  storage.set('theme', next.theme);
  storage.set('appearance', next.appearance);
  storage.set('font', next.font);
  storage.set('bold', next.bold);
  storage.set('customize', next.customize);
  storage.set(STEP_KEYS.line_spacing, next.line_spacing);
  storage.set(STEP_KEYS.letter_spacing, next.letter_spacing);
  storage.set(STEP_KEYS.word_spacing, next.word_spacing);
  storage.set(STEP_KEYS.margins, next.margins);
  storage.set('justify', next.justify);
  storage.set('tag_chips', next.tag_chips);
  storage.set('show_shorts', next.show_shorts);
  current = next;
  for (const notify of listeners) notify();
}

async function push(): Promise<void> {
  const { error } = await supabase.from('preferences').upsert({ ...current, updated_at: new Date().toISOString() });
  if (error) track('prefs_sync_failed', {});
}

function pushSoon(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    push();
  }, PUSH_DELAY_MS);
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

export const usePrefs = (): Prefs => useSyncExternalStore(subscribe, () => current);

export function setPrefs(patch: Partial<Prefs>): void {
  write({ ...current, ...patch, text_size: clampSize(patch.text_size ?? current.text_size) });
  pushSoon();
}

export async function pullPrefs(): Promise<void> {
  const { data, error } = await supabase
    .from('preferences')
    .select(
      'text_size, theme, appearance, font, bold, customize, line_spacing, letter_spacing, word_spacing, margins, justify, tag_chips, show_shorts',
    )
    .maybeSingle();
  if (error) return;
  if (data) write(asPrefs(data));
  else if (storage.getAllKeys().length > 0) await push();
}
