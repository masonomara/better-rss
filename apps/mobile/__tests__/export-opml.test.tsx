import { Alert } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockExportOpml = jest.fn();

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../src/theme/useTheme.ts', () => ({
  useTheme: () => ({ background: '#fff', surfaceOne: '#eee', textHigh: '#000', textMedium: '#333', textLow: '#999', border: '#ddd' }),
}));
jest.mock('../src/auth/account.ts', () => ({ authMessage: () => 'Something went wrong. Try again.' }));
jest.mock('../src/data/tags.ts', () => ({ useTags: () => ({ data: [] }) }));
jest.mock('../src/data/follows.ts', () => ({
  useFollowToggle: () => jest.fn(),
  useFollows: () => ({
    data: [{ id: 'f1', title: 'Feed', section: null, image_url: null, kind: 'article', health: 'ok', followed_at: '', url: 'https://a.test/feed', site_url: null }],
    isPending: false,
    isRefetching: false,
    isFetching: false,
    refetch: jest.fn(),
  }),
}));
jest.mock('../src/data/opml.ts', () => ({
  exportOpml: (...args: unknown[]) => mockExportOpml(...args),
  pickAndImport: jest.fn(),
  dismissImportReport: jest.fn(),
  useImportStatus: () => ({ data: undefined }),
  useRefreshAfterImport: () => jest.fn(),
}));
jest.mock('../src/components/FeedImage.tsx', () => ({ FeedImage: () => null }));

import { FollowsScreen } from '../src/screens/FollowsScreen.tsx';

test('a failed export tells the user instead of doing nothing', async () => {
  mockExportOpml.mockRejectedValue(new TypeError("Cannot read properties of undefined (reading 'substring')"));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  let tree: TestRenderer.ReactTestRenderer | undefined;
  await act(async () => {
    tree = TestRenderer.create(<FollowsScreen />);
  });
  const button = tree!.root.findAll((node) => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function' && node.findAll((child) => child.props.children === 'Export OPML').length > 0)[0];
  await act(async () => {
    await button!.props.onPress();
  });
  expect(alert).toHaveBeenCalledWith('Could not export', expect.any(String));
});
