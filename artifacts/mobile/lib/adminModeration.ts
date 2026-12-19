type ListingRow = { listingId?: number | string | null; id?: number | string | null };

export function visibleListingIds(visibleRows: readonly ListingRow[]): number[] {
  const ids = visibleRows.map(row => Number(row.listingId ?? row.id));
  return [...new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0))];
}

export function moderationSummary(result: {
  total: number;
  ok: number;
  results: Array<{ id: number; ok: boolean }>;
} | null, expected: number) {
  if (!result || result.total !== expected || !Array.isArray(result.results)
    || result.results.length !== expected || result.results.filter(row => row.ok === true).length !== result.ok) {
    return { title: "Result unavailable", message: "Check the queue before trying again." };
  }
  const failed = result.results.filter(row => !row.ok).map(row => "#" + row.id);
  return {
    title: failed.length ? "Review incomplete" : "Review complete",
    message: `${result.ok} of ${expected} updated.` + (failed.length ? " Failed: " + failed.join(", ") : ""),
  };
}
