import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('../src/lib/prefs.ts', () => ({
  usePrefs: () => ({ text_size: 17, theme: 'white', appearance: 'light', font: 'georgia', line_spacing: 'normal', letter_spacing: 'normal', tag_chips: true }),
}));
jest.mock('../src/theme/useTheme.ts', () => ({
  useTheme: () => ({ background: '#fff', surfaceOne: '#eee', textHigh: '#000', textMedium: '#333', textLow: '#999', border: '#ddd' }),
}));
jest.mock('../src/data/open-item.ts', () => ({ openTarget: () => 'reader', useOpenItem: () => jest.fn() }));
jest.mock('../src/components/CardMenu.tsx', () => ({ CardMenu: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../src/components/CardControls.tsx', () => ({ CardControls: () => null }));
jest.mock('../src/components/MetaLine.tsx', () => ({ MetaLine: () => null }));
jest.mock('../src/components/Icon.tsx', () => ({ Icon: () => null }));

import { ItemRow } from '../src/components/ItemRow.tsx';
import { VideoRow } from '../src/components/VideoRow.tsx';

const card = {
  id: 1, feed_id: 'f', url: 'https://a.test/1', title: 'A title', summary: 'A summary', image_url: null, published_at: null,
  sort_at: '2026-11-29T00:00:00Z', reader_ready: true, feed_title: 'Feed', feed_image_url: null, feed_kind: 'article' as const, duration_s: null,
};

function fontsOf(element: React.ReactElement): unknown[] {
  let tree: TestRenderer.ReactTestRenderer | undefined;
  act(() => {
    tree = TestRenderer.create(element);
  });
  return tree!.root.findAllByType(Text).map((node) => [node.props.style].flat(Infinity).reduce((font: unknown, style) => style?.fontFamily ?? font, undefined));
}

test('article card title and summary use the font chosen in the Aa sheet', () => {
  expect(fontsOf(<ItemRow card={card} />)).toEqual(['Georgia', 'Georgia']);
});

test('video card title uses the font chosen in the Aa sheet', () => {
  expect(fontsOf(<VideoRow card={{ ...card, feed_kind: 'video' }} />)).toEqual(['Georgia']);
});
