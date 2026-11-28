/**
 * Lower-case, accent-free text for matching ("Príncipe" matches "principe"). In its own module
 * so user interfaces can use it without pulling in the search implementation.
 */
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}
