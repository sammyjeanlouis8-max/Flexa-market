// A category or a canned mobile label is not an explanation of a decision.
const CATEGORIES = new Set(["spam", "abuse", "suspicious_activity", "other", "policy_violation", "fraud", "fake_account"]);

export function parseAccountModerationReason(reason: unknown, notes?: unknown): string | null {
  if (typeof reason !== "string") return null;
  const raw = reason.trim();
  const category = raw.toLowerCase();
  const detail = typeof notes === "string" ? notes.trim() : "";
  const explanation = CATEGORIES.has(category) ? detail : raw;
  if (explanation.length < 10 || explanation.length > 500 ||
      /^(banned|restricted|blocked|suspended) from native flexa control$/i.test(explanation)) return null;
  const result = CATEGORIES.has(category) ? `${category}: ${detail}` : explanation;
  return result.length <= 500 ? result : null;
}
