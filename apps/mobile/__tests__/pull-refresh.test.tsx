import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@shopify/flash-list', () => ({ FlashList: () => null }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../src/theme/useTheme.ts', () => ({
  useTheme: () => ({ background: '#fff', surfaceOne: '#eee', textHigh: '#000', textMedium: '#333', textLow: '#999', border: '#ddd' }),
}));
jest.mock('../src/components/CardRow.tsx', () => ({ CardRow: () => null }));
jest.mock('../src/components/HelpRow.tsx', () => ({ HelpRow: () => null }));
jest.mock('../src/components/FollowButton.tsx', () => ({ FollowButton: () => null }));
jest.mock('../src/data/offline.ts', () => ({ isOnlineOnly: () => false }));
jest.mock('../src/data/library.ts', () => ({
  useCollections: () => ({ data: [] }),
  useSaved: () => ({ data: [], isPending: false, isRefetching: true, refetch: jest.fn() }),
}));

import { FlashList } from '@shopify/flash-list';
import { FeedRowList } from '../src/components/FeedListRow.tsx';
import { SavedScreen } from '../src/screens/SavedScreen.tsx';

const backgroundRefetch = { data: [], isRefetching: true, hasNextPage: false, isFetchingNextPage: false, refetch: jest.fn(), fetchNextPage: jest.fn() };

function listRefreshing(element: React.ReactElement): boolean {
  let tree: TestRenderer.ReactTestRenderer | undefined;
  act(() => {
    tree = TestRenderer.create(element);
  });
  return tree!.root.findByType(FlashList).props.refreshing;
}

test('a background refetch does not show the pull-to-refresh spinner on Saved', () => {
  const props = { route: { params: { place: { kind: 'liked' } } }, navigation: { setOptions: jest.fn() } };
  expect(listRefreshing(<SavedScreen {...(props as never)} />)).toBe(false);
});

test('a background refetch does not show the pull-to-refresh spinner on feed lists', () => {
  expect(listRefreshing(<FeedRowList feeds={backgroundRefetch as never} source="category" />)).toBe(false);
});

test('pulling shows the spinner until the refetch settles', async () => {
  let finish: () => void = () => {};
  const refetch = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  let tree: TestRenderer.ReactTestRenderer | undefined;
  act(() => {
    tree = TestRenderer.create(<FeedRowList feeds={{ ...backgroundRefetch, isRefetching: false, refetch } as never} source="category" />);
  });
  const list = () => tree!.root.findByType(FlashList);
  let pull: Promise<unknown> = Promise.resolve();
  act(() => {
    pull = list().props.onRefresh();
  });
  expect(list().props.refreshing).toBe(true);
  await act(async () => {
    finish();
    await pull;
  });
  expect(list().props.refreshing).toBe(false);
});
