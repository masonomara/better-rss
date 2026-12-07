import { Buffer } from 'buffer';
global.Buffer = Buffer;

import { Alert } from 'react-native';

// NativeDevice is mapped to NativeDeviceMock via moduleNameMapper.
import { exportOpml } from '../src/data/opml';
import NativeDevice from '../specs/NativeDeviceMock';

// Access the jest.fn() from the mock spec to verify calls.
const shareFile = (NativeDevice as any).shareFile as jest.MockedFunction<typeof NativeDevice.shareFile>;
const alertSpy = jest.spyOn(Alert, 'alert');

const feeds = [
  { id: '1', title: 'Tech News', url: 'https://tech.test/feed', site_url: 'https://tech.test', section: 'tech', health: 'ok', image_url: null, kind: 'rss' as const },
  { id: '2', title: 'Sports', url: 'https://sports.test/rss', site_url: null, section: 'sports', health: 'ok', image_url: null, kind: 'atom' as const },
];
const tags = [
  { id: 't1', name: 'Tech', feed_ids: ['1'] },
  { id: 't2', name: 'Breaking', feed_ids: ['1'] },
];

describe('exportOpml', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('generates OPML XML and passes it to shareFile', async () => {
    await exportOpml(feeds, tags);
    expect(shareFile).toHaveBeenCalledWith(
      'Better RSS.opml',
      expect.stringContaining('<?xml version="1.0" encoding="UTF-8"?>'),
    );
  });

  it('groups feeds by first sorted tag', async () => {
    await exportOpml(feeds, tags);
    expect(shareFile).toHaveBeenLastCalledWith(
      'Better RSS.opml',
      expect.stringContaining('<outline text="Breaking"'),
    );
  });

  it('handles shareFile errors gracefully with Alert', async () => {
    const error = new Error('Share failed');
    (NativeDevice as any).shareFile.mockRejectedValueOnce(error);
    await exportOpml(feeds, tags);
    expect(alertSpy).toHaveBeenCalledWith('Export failed', 'Share failed');
  });
});
