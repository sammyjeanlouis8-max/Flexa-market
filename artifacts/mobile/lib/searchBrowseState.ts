/**
 * In-memory browse state so Search restores query / filters / scroll
 * when the user returns from a product detail screen.
 */

export type SearchBrowseState = {
  query: string;
  category: string | null;
  boostedOnly: boolean;
  scrollOffset: number;
};

let saved: SearchBrowseState | null = null;

export function saveSearchBrowseState(next: SearchBrowseState): void {
  saved = {
    query: next.query ?? "",
    category: next.category ?? null,
    boostedOnly: !!next.boostedOnly,
    scrollOffset:
      Number.isFinite(next.scrollOffset) && next.scrollOffset > 0
        ? next.scrollOffset
        : 0,
  };
}

export function peekSearchBrowseState(): SearchBrowseState | null {
  return saved ? { ...saved } : null;
}

export function clearSearchBrowseState(): void {
  saved = null;
}
