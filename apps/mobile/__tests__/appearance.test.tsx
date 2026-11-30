import { DEFAULT_PREFS, resetTheme, themePatch, type Prefs } from '@better-rss/core/prefs.ts';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

let mockPrefs: Prefs = DEFAULT_PREFS;
const mockSetPrefs = jest.fn();

jest.mock('../src/lib/prefs.ts', () => ({ usePrefs: () => mockPrefs, setPrefs: (patch: unknown) => mockSetPrefs(patch) }));
jest.mock('../src/lib/analytics.ts', () => ({ track: jest.fn() }));

import { AppearanceScreen } from '../src/screens/AppearanceScreen.tsx';

function render(prefs: Partial<Prefs> = {}) {
  mockPrefs = { ...DEFAULT_PREFS, ...prefs };
  mockSetPrefs.mockClear();
  let tree: TestRenderer.ReactTestRenderer | undefined;
  act(() => {
    tree = TestRenderer.create(<AppearanceScreen />);
  });
  return tree!.root;
}

const byLabel = (root: TestRenderer.ReactTestInstance, label: string) =>
  root.find((node) => node.props.accessibilityLabel === label && typeof node.type !== 'string' && node.props.onPress !== undefined);

test('offers the six Apple Books themes', () => {
  const root = render();
  const names = root.findAllByType(Text).map((node) => node.props.children);
  for (const name of ['Original', 'Quiet', 'Paper', 'Bold', 'Calm', 'Focus']) expect(names).toContain(name);
});

test('choosing a theme brings its font and bold text', () => {
  const root = render();
  act(() => byLabel(root, 'Bold theme').props.onPress());
  expect(mockSetPrefs).toHaveBeenCalledWith(themePatch('bold'));
});

test('layout sliders appear only once Customize is on', () => {
  const adjustable = (root: TestRenderer.ReactTestInstance) =>
    root.findAll((node) => node.props.accessibilityRole === 'adjustable' && typeof node.type !== 'string');
  expect(adjustable(render())).toHaveLength(0);
  const sliders = adjustable(render({ customize: true }));
  expect(sliders.map((node) => node.props.accessibilityLabel)).toEqual(['Line Spacing', 'Character Spacing', 'Word Spacing', 'Margins']);
  act(() => sliders[0]!.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
  expect(mockSetPrefs).toHaveBeenCalledWith({ line_spacing: 3 });
});

test('Reset Theme restores the theme defaults', () => {
  const root = render({ theme: 'calm', font: 'georgia', customize: true, margins: 4 });
  act(() => byLabel(root, 'Reset Theme').props.onPress());
  expect(mockSetPrefs).toHaveBeenCalledWith(resetTheme('calm'));
});
