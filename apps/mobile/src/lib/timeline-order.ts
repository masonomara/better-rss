export type Position = { sort_at: string; id: number };

function comparePosition(a: Position, b: Position): number {
  const byTime = Date.parse(a.sort_at) - Date.parse(b.sort_at);
  return byTime !== 0 ? byTime : a.id - b.id;
}

export function markerIndex(items: readonly Position[], seen: Position | null): number | null {
  if (!seen) return null;
  const index = items.findIndex((item) => comparePosition(item, seen) <= 0);
  return index > 0 ? index : null;
}

export function newestOf(items: readonly Position[]): Position | null {
  return items.reduce<Position | null>(
    (best, item) => (best === null || comparePosition(item, best) > 0 ? item : best),
    null,
  );
}

export function isAhead(candidate: Position, known: Position | null | undefined): boolean {
  return !known || comparePosition(candidate, known) > 0;
}
