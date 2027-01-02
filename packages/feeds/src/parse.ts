import { parseFeed } from 'feedsmith';
import type { RawFeed, RawItem } from './feed-types.ts';

export class NotAFeedError extends Error {}

const keepDateText = (raw: string): string => raw;

const withUrl = (items: { url?: string; type?: string }[] | undefined): RawItem['enclosures'] =>
  (items ?? []).flatMap((item) => (item.url ? [{ url: item.url, type: item.type }] : []));

type TextValue = string | { value?: string } | undefined;

const textOf = (text: TextValue): string | undefined => (typeof text === 'string' ? text : text?.value) || undefined;

type MediaLike =
  | {
      contents?: { url?: string; medium?: string; type?: string }[];
      thumbnails?: { url?: string }[];
      groups?: MediaLike[];
    }
  | undefined;

function mediaImages(media: MediaLike): Pick<RawItem, 'mediaImage' | 'mediaThumbnail'> {
  const scopes = [media, ...(media?.groups ?? [])];
  return {
    mediaImage: scopes
      .flatMap((scope) => scope?.contents ?? [])
      .find((content) => content.medium === 'image' || content.type?.startsWith('image/'))?.url,
    mediaThumbnail: scopes.flatMap((scope) => scope?.thumbnails ?? [])[0]?.url,
  };
}

const present = (values: (string | undefined)[]): string[] => values.flatMap((value) => (value ? [value] : []));

type ItunesCategory = { text?: string; categories?: ItunesCategory[] };

const itunesCategories = (categories: ItunesCategory[] | undefined): string[] =>
  (categories ?? []).flatMap((category) => [...present([category.text]), ...itunesCategories(category.categories)]);

function alternateLink(links: { href?: string; rel?: string }[] | undefined): string | undefined {
  return links?.find((link) => !link.rel || link.rel === 'alternate')?.href;
}

export function parseFeedBody(body: string): RawFeed {
  let result: ReturnType<typeof parseFeed<string>>;
  try {
    result = parseFeed(body, { parseDateFn: keepDateText });
  } catch (error) {
    throw new NotAFeedError(error instanceof Error ? error.message : String(error));
  }

  switch (result.format) {
    case 'rss': {
      const feed = result.feed;
      return {
        title: feed.title,
        siteUrl: feed.link,
        description: feed.description,
        ttl: feed.ttl,
        categories: [
          ...present((feed.categories ?? []).map((category) => category.name)),
          ...itunesCategories(feed.itunes?.categories),
        ],
        image: feed.image?.url ?? feed.itunes?.image,
        items: (feed.items ?? []).map(
          (item): RawItem => ({
            guid: item.guid?.value,
            link: item.link,
            title: item.title,
            html: item.content?.encoded ?? item.description,
            summaryHtml: item.description,
            published: item.pubDate ?? item.dc?.dates?.[0],
            updated: item.atom?.updated,
            author: item.authors?.[0]?.name ?? item.dc?.creators?.[0],
            categories: present((item.categories ?? []).map((category) => category.name)),
            durationS: item.itunes?.duration,
            enclosures: withUrl(item.enclosures),
            ...mediaImages(item.media),
          }),
        ),
      };
    }
    case 'atom': {
      const feed = result.feed;
      return {
        title: textOf(feed.title),
        siteUrl: alternateLink(feed.links),
        description: textOf(feed.subtitle),
        image: feed.logo ?? feed.icon,
        categories: present((feed.categories ?? []).map((category) => category.label ?? category.term)),
        items: (feed.entries ?? []).map(
          (entry): RawItem => ({
            guid: entry.id,
            link: alternateLink(entry.links),
            title: textOf(entry.title),
            html: textOf(entry.content) ?? textOf(entry.summary),
            summaryHtml: textOf(entry.summary),
            published: entry.published,
            updated: entry.updated,
            author: entry.authors?.[0]?.name,
            categories: present((entry.categories ?? []).map((category) => category.label ?? category.term)),
            enclosures: withUrl(
              (entry.links ?? [])
                .filter((link) => link.rel === 'enclosure')
                .map((link) => ({ url: link.href, type: link.type })),
            ),
            ...mediaImages(entry.media),
          }),
        ),
      };
    }
    case 'rdf': {
      const feed = result.feed;
      return {
        title: feed.title,
        siteUrl: feed.link,
        description: feed.description,
        items: (feed.items ?? []).map(
          (item): RawItem => ({
            link: item.link,
            title: item.title,
            html: item.description,
            summaryHtml: item.description,
            published: item.dc?.dates?.[0],
            author: item.dc?.creators?.[0],
            enclosures: [],
          }),
        ),
      };
    }
    case 'json': {
      const feed = result.feed;
      return {
        title: feed.title,
        siteUrl: feed.home_page_url,
        description: feed.description,
        image: feed.icon,
        items: (feed.items ?? []).map(
          (item): RawItem => ({
            guid: item.id,
            link: item.url,
            title: item.title,
            html: item.content_html ?? item.content_text,
            summaryHtml: item.summary,
            published: item.date_published,
            updated: item.date_modified,
            author: item.authors?.[0]?.name,
            mediaImage: item.image,
            categories: present(item.tags ?? []),
            durationS: item.attachments?.find((a) => a.duration_in_seconds)?.duration_in_seconds,
            enclosures: withUrl((item.attachments ?? []).map((a) => ({ url: a.url, type: a.mime_type }))),
          }),
        ),
      };
    }
  }
}
