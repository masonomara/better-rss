export function pickItemImage(candidates: {
  mediaImage?: string | null;
  mediaThumbnail?: string | null;
  enclosureImage?: string | null;
  firstContentImage?: string | null;
}): string | null {
  return (
    candidates.mediaImage ||
    candidates.mediaThumbnail ||
    candidates.enclosureImage ||
    candidates.firstContentImage ||
    null
  );
}
