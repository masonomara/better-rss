import { escapeUTF8 } from 'entities';
import { readerTypeScale } from '../theme/typography-spec.ts';

export type ReaderDoc = {
  title: string;
  publication: string;
  author: string | null;
  date: string | null;
  url: string | null;
  html: string;
  image: { src: string; original: string } | null;
};

export type ReaderStyle = {
  background: string;
  text: string;
  secondary: string;
  link: string;
  titleFont: string;
  bodyFont: string;
  size: number;
  lineHeight: number;
  letterSpacingEm: number;
  wordSpacingEm: number;
  marginPx: number;
  bold: boolean;
  justify: boolean;
};

const CSP = "default-src 'none'; img-src https: data:; media-src https:; style-src 'unsafe-inline'";
const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, monospace';

export function readerHtml(doc: ReaderDoc, style: ReaderStyle): string {
  const scale = readerTypeScale(style.size);
  const byline = [doc.publication, doc.author, doc.date]
    .filter((part): part is string => Boolean(part))
    .map((part) => escapeUTF8(part))
    .join(' · ');
  const source = doc.url
    ? `<a class="source" href="${escapeUTF8(doc.url)}">${byline}</a>`
    : `<span class="source">${byline}</span>`;
  const lead =
    doc.image && !doc.html.includes(doc.image.original)
      ? `<img class="lead" alt="" src="${escapeUTF8(doc.image.src)}">\n`
      : '';
  const letterSpacing = style.letterSpacingEm !== 0 ? ` letter-spacing: ${style.letterSpacingEm}em;` : '';
  const wordSpacing = style.wordSpacingEm !== 0 ? ` word-spacing: ${style.wordSpacingEm}em;` : '';
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { color-scheme: light dark; }
body { margin: 0; padding: 24px ${style.marginPx}px 64px; background: ${style.background}; color: ${style.text};
       font: ${style.size}px/${style.lineHeight} ${style.bodyFont};${letterSpacing}${wordSpacing}
       -webkit-text-size-adjust: 100%; overflow-wrap: anywhere; }
article { font-weight: ${style.bold ? 600 : 400}; text-align: ${style.justify ? 'justify' : 'start'};${style.justify ? ' hyphens: auto; -webkit-hyphens: auto;' : ''} }
h1 { font: ${scale.h1.fontWeight} ${scale.h1.fontSize}px/${scale.h1.lineHeight}px ${style.titleFont}; margin: 0 0 8px; }
article h1, article h2 { font: ${scale.h2.fontWeight} ${scale.h2.fontSize}px/${scale.h2.lineHeight}px ${style.titleFont}; margin: 1.5em 0 0.5em; }
article h3 { font: ${scale.h3.fontWeight} ${scale.h3.fontSize}px/${scale.h3.lineHeight}px ${style.titleFont}; margin: 1.35em 0 0.45em; }
article h4, article h5, article h6 { font: ${scale.h4.fontWeight} ${scale.h4.fontSize}px/${scale.h4.lineHeight}px ${style.titleFont}; margin: 1.25em 0 0.4em; }
.source { display: block; color: ${style.secondary}; font: ${scale.meta.fontWeight} ${scale.meta.fontSize}px/${scale.meta.lineHeight}px ${style.bodyFont}; margin-bottom: 24px; text-decoration: none; }
p, ul, ol, blockquote, pre, figure { margin: 0 0 1em; }
blockquote { padding-left: 16px; border-left: 3px solid ${style.secondary}; color: ${style.secondary}; }
figcaption, small { font-size: ${scale.caption.fontSize}px; line-height: ${scale.caption.lineHeight}px; color: ${style.secondary}; }
code, pre { font-family: ${MONO_FONT}; font-size: ${scale.codeSize}px; line-height: 1.45; }
pre code { font-size: inherit; }
a { color: ${style.link}; }
img, video { max-width: 100%; height: auto; border-radius: 8px; }
.lead { display: block; width: 100%; margin-bottom: 24px; }
iframe { display: none; }
pre { overflow-x: auto; } table { display: block; overflow-x: auto; font-variant-numeric: tabular-nums; }
</style></head><body>
<h1>${escapeUTF8(doc.title)}</h1>${source}
${lead}<article>${doc.html}</article>
</body></html>`;
}

const HOUR_MS = 60 * 60 * 1000;

export function readerDate(
  publishedAt: Date | null,
  firstSeenAt: Date | null,
  format: (date: Date) => string,
): string | null {
  if (!publishedAt) return null;
  const updated = firstSeenAt !== null && publishedAt.getTime() > firstSeenAt.getTime() + HOUR_MS;
  return `${updated ? 'Updated ' : ''}${format(publishedAt)}`;
}
