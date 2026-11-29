import {
  APPEARANCES,
  asPrefs,
  clampSize,
  DEFAULT_PREFS,
  FONT_NAMES,
  LETTER_SPACINGS,
  LINE_SPACINGS,
  oneOf,
  THEMES,
  type Prefs,
} from '@better-rss/core/prefs.ts';
import { useSyncExternalStore } from 'react';
import { createMMKV } from 'react-native-mmkv';
import { track } from './analytics.ts';
import { supabase } from './supabase.ts';

const storage = createMMKV({ id: 'prefs' });
const listeners = new Set<() => void>();
const PUSH_DELAY_MS = 1000;

function read(): Prefs {
  return {
    text_size: clampSize(storage.getNumber('text_size') ?? DEFAULT_PREFS.text_size),
    theme: oneOf(THEMES, storage.getString('theme'), DEFAULT_PREFS.theme),
    appearance: oneOf(APPEARANCES, storage.getString('appearance'), DEFAULT_PREFS.appearance),
    font: oneOf(FONT_NAMES, storage.getString('font'), DEFAULT_PREFS.font),
    line_spacing: oneOf(LINE_SPACINGS, storage.getString('line_spacing'), DEFAULT_PREFS.line_spacing),
    letter_spacing: oneOf(LETTER_SPACINGS, storage.getString('letter_spacing'), DEFAULT_PREFS.letter_spacing),
    tag_chips: storage.getBoolean('tag_chips') ?? DEFAULT_PREFS.tag_chips,
  };
}

let current = read();
let timer: ReturnType<typeof setTimeout> | null = null;

function write(next: Prefs): void {
  storage.set('text_size', next.text_size);
  storage.set('theme', next.theme);
  storage.set('appearance', next.appearance);
  storage.set('font', next.font);
  storage.set('line_spacing', next.line_spacing);
  storage.set('letter_spacing', next.letter_spacing);
  storage.set('tag_chips', next.tag_chips);
  current = next;
  listeners.forEach((notify) => notify());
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

export const getPrefs = (): Prefs => current;

export function setPrefs(patch: Partial<Prefs>): void {
  write({ ...current, ...patch, text_size: clampSize(patch.text_size ?? current.text_size) });
  pushSoon();
}

export async function pullPrefs(): Promise<void> {
  const { data, error } = await supabase
    .from('preferences')
    .select('text_size, theme, appearance, font, line_spacing, letter_spacing, tag_chips')
    .maybeSingle();
  if (error) return;
  if (data) write(asPrefs(data));
  else if (storage.getAllKeys().length > 0) await push();
}
