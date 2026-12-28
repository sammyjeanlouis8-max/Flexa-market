/** Wholesale product likes/comments helpers — keep favorites untouched. */

export const WHOLESALE_COMMENT_MAX_LEN = 500;
export const WHOLESALE_COMMENT_PAGE_SIZE = 20;

const SPAM_PATTERNS = [
  /(.)\1{9,}/i,
  /https?:\/\/\S+/i,
  /\b(buy now|click here|crypto airdrop|free money)\b/i,
];

export function normalizeWholesaleCommentBody(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const body = raw.replace(/\s+/g, " ").trim();
  if (!body) return null;
  if (body.length > WHOLESALE_COMMENT_MAX_LEN) return null;
  return body;
}

export function isWholesaleCommentSpam(body: string): boolean {
  return SPAM_PATTERNS.some((re) => re.test(body));
}

export type WholesaleSocialAction = "like" | "unlike" | "comment" | "delete" | "report";

export function parseWholesaleSocialAction(raw: unknown): WholesaleSocialAction | null {
  const action = String(raw ?? "").trim().toLowerCase();
  if (action === "like" || action === "unlike" || action === "comment" || action === "delete" || action === "report") {
    return action;
  }
  return null;
}
