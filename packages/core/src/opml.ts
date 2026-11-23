import { parseOpml } from 'feedsmith';

export type OpmlFeed = { url: string; title: string | null; group: string | null };

type Outline = NonNullable<NonNullable<ReturnType<typeof parseOpml>['body']>['outlines']>[number];

function walk(outlines: Outline[] | undefined, group: string | null, out: OpmlFeed[]): void {
  for (const outline of outlines ?? []) {
    if (outline.xmlUrl) {
      out.push({ url: outline.xmlUrl, title: outline.title ?? outline.text ?? null, group });
    } else {
      walk(outline.outlines, outline.title ?? outline.text ?? group, out);
    }
  }
}

export function readOpml(xml: string): OpmlFeed[] {
  const out: OpmlFeed[] = [];
  walk(parseOpml(xml).body?.outlines, null, out);
  return out;
}
