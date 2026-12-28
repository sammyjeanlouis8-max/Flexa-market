/** Search/category lifecycle helpers shared by iOS and Android. No React dependency. */
export type CatalogSelection = {
  country: string;
  allCountries: boolean;
  category: string | null;
  query: string;
  boostedOnly: boolean;
};

export function normalizeCatalogCategory(value: string | null | undefined): string | null {
  const slug = value?.trim();
  return !slug || slug.toLowerCase() === "all" ? null : slug;
}

export function buildCatalogListingParams(
  selection: CatalogSelection,
  page: number,
) {
  return {
    country: selection.allCountries ? undefined : selection.country,
    allCountries: selection.allCountries,
    q: selection.query.trim() || undefined,
    category: normalizeCatalogCategory(selection.category) ?? undefined,
    boosted: selection.boostedOnly || undefined,
    scope: "country" as const,
    catalogBrowse: true,
    page,
    limit: 40,
  };
}

/** Reject malformed API responses instead of presenting a false empty catalog. */
export function assertCatalogPage<T extends { listings: unknown; page: number; totalPages: number }>(
  value: T,
  expectedPage: number,
): T {
  if (!value || !Array.isArray(value.listings) ||
      value.page !== expectedPage || !Number.isInteger(value.totalPages) ||
      value.totalPages < 0) {
    throw new Error("Invalid catalog page");
  }
  return value;
}

export function appendUniqueCatalogRows<T extends { id: number }>(previous: T[], next: T[]): T[] {
  const seen = new Set(previous.map((item) => item.id));
  return [...previous, ...next.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  })];
}

export function catalogErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Network request failed";
}

/**
 * Each slot owns one request. Superseding, blurring or unmounting invalidates
 * the previous request even when a native fetch implementation ignores abort.
 * Timeout rejects the caller and aborts transport; a timeout is still current
 * so the UI can surface a retryable error rather than hang indefinitely.
 */
export function createCatalogRequestSlot(timeoutMs = 20000) {
  let active: AbortController | null = null;

  function cancel() {
    const previous = active;
    active = null;
    previous?.abort();
  }

  function start() {
    cancel();
    const controller = new AbortController();
    const { signal } = controller;
    active = controller;

    return {
      signal,
      isCurrent: () => active === controller,
      finish: () => {
        if (active === controller) active = null;
      },
      async run<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
        let timer: ReturnType<typeof setTimeout> | undefined;
        let onAbort: (() => void) | undefined;
        try {
          return await Promise.race([
            new Promise<never>((_, reject) => {
              onAbort = () => reject(new Error("Catalog request cancelled"));
              if (signal.aborted) onAbort();
              else signal.addEventListener("abort", onAbort, { once: true });
              timer = setTimeout(() => {
                reject(new Error("Network request failed"));
                controller.abort();
              }, timeoutMs);
            }),
            Promise.resolve().then(() => {
              if (signal.aborted) throw new Error("Catalog request cancelled");
              return operation(signal);
            }),
          ]);
        } finally {
          if (timer !== undefined) clearTimeout(timer);
          if (onAbort) signal.removeEventListener("abort", onAbort);
        }
      },
    };
  }

  return { cancel, start, isBusy: () => active !== null };
}
