import { escapeUTF8 } from 'entities';

export type ReaderDoc = {
  title: string;
  publication: string;
  author: string | null;
  date: string | null;
  url: string | null;
  html: string;
};

export type ReaderStyle = {
  background: string;
  text: string;
  secondary: string;
  link: string;
  titleFont: string;
  bodyFont: string;
  size: number;
};

const CSP = "default-src 'none'; img-src https: data:; media-src https:; style-src 'unsafe-inline'";

export function readerHtml(doc: ReaderDoc, style: ReaderStyle): string {
  const byline = [doc.publication, doc.author, doc.date]
    .filter((part): part is string => Boolean(part))
    .map((part) => escapeUTF8(part))
    .join(' · ');
  const source = doc.url
    ? `<a class="source" href="${escapeUTF8(doc.url)}">${byline}</a>`
    : `<span class="source">${byline}</span>`;
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { color-scheme: light dark; }
body { margin: 0; padding: 24px 20px 64px; background: ${style.background}; color: ${style.text};
       font: ${style.size}px/1.55 ${style.bodyFont}; -webkit-text-size-adjust: 100%; overflow-wrap: anywhere; }
h1 { font: 600 ${Math.round(style.size * 1.5)}px/1.2 ${style.titleFont}; letter-spacing: -0.2px; margin: 0 0 8px; }
.source { display: block; color: ${style.secondary}; font-size: ${style.size - 3}px; margin-bottom: 24px; text-decoration: none; }
a { color: ${style.link}; }
img, video { max-width: 100%; height: auto; border-radius: 8px; }
iframe { display: none; }
pre { overflow-x: auto; } table { display: block; overflow-x: auto; }
</style></head><body>
<h1>${escapeUTF8(doc.title)}</h1>${source}
<article>${doc.html}</article>
</body></html>`;
}
