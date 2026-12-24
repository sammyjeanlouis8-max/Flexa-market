import type { TFunction } from "i18next";

const categories = new Set(["spam", "abuse", "suspicious_activity", "other", "policy_violation", "fraud", "fake_account"]);
/** Older restrictions can contain only a category, not an actual explanation. */
export function formatRestrictionReason(value: unknown, t: TFunction): string {
  const reason = typeof value === "string" ? value.trim().slice(0, 500) : "";
  if (!reason || /^(banned|restricted|blocked|suspended) from native flexa control$/i.test(reason)) return t("restriction.reasonMissing");
  if (categories.has(reason.toLowerCase())) {
    return t("restriction.reasonCategoryOnly", { category: t("restriction.categories." + reason.toLowerCase()) });
  }
  return t("restriction.reasonRecorded", { reason });
}
export function isRestrictionError(error: unknown): boolean {
  const candidate = error as { status?: number; data?: { code?: string; error?: string }; message?: string } | null;
  return candidate?.status === 403 && (candidate.data?.code === "USER_RESTRICTED" || candidate.data?.error === "USER_RESTRICTED");
}
