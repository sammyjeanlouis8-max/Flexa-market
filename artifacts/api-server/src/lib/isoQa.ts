/**
 * Isolated Flexa QA accounts (Cloud Agent / TestFlight harness).
 * Pattern: local-part contains `+qa.` (e.g. owner+qa.buyer.9bb2@…).
 * These share one egress IP by design — never treat them as production
 * multi-account fraud signals.
 */
export function isIsolatedQaEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = String(email).trim().toLowerCase();
  return /\+qa\./.test(normalized);
}
