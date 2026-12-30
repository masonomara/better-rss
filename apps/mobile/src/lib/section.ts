export const MAX_SECTION_WORDS = 4;

export function displaySection(section: string | null): string | null {
  if (!section) return null;
  return section.trim().split(/\s+/).length <= MAX_SECTION_WORDS ? section : null;
}
