import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { formatRestrictionReason, isRestrictionError } from "../../../marketplace/src/lib/restrictionNotice";
import { activeRestriction, restrictionFromError, restrictionNotice } from "../../../mobile/lib/restrictionNotice";

const t = ((key: string, params?: Record<string, string>) => {
  if (key === "restriction.reasonRecorded") return "Recorded reason: " + params?.reason;
  if (key === "restriction.reasonCategoryOnly") return "Category only: " + params?.category;
  if (key === "restriction.reasonMissing") return "No specific reason recorded";
  return key;
}) as any;
const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("clear account restriction notices", () => {
  it("shows a real recorded explanation on web and native", () => {
    const reason = "Repeated documented abusive messages";
    expect(formatRestrictionReason(reason, t)).toContain(reason);
    expect(restrictionNotice({ isRestricted: true, restrictionReason: reason }, "fr").reason).toBe("Motif enregistré : " + reason);
    expect(restrictionNotice({ isRestricted: true, restrictionReason: reason }, "ht").reason).toBe("Rezon ki anrejistre: " + reason);
  });
  it.each([null, "", "   ", "Restricted from native Flexa Control"])("does not invent a reason when %s", reason => {
    expect(formatRestrictionReason(reason, t)).toBe("No specific reason recorded");
    expect(restrictionNotice({ restrictionReason: reason }, "fr").reason).toContain("Aucun motif précis");
  });
  it("explains a legacy category without treating suspicion as proof", () => {
    expect(formatRestrictionReason("suspicious_activity", t)).toContain("Category only");
    expect(restrictionNotice({ restrictionReason: "fraud" }, "fr").reason).toContain("suspicion de fraude");
    expect(restrictionNotice({ restrictionReason: "fraud" }, "fr").reason).toContain("Aucun motif précis");
  });
  it("does not block active or expired accounts", () => {
    const now = Date.parse("2026-12-24T12:00:00Z");
    expect(activeRestriction({ isRestricted: false }, now)).toBe(false);
    expect(activeRestriction({ isRestricted: true, restrictedUntil: "2026-12-24T11:00:00Z" }, now)).toBe(false);
    expect(activeRestriction({ isRestricted: true, restrictedUntil: "2026-12-27T12:00:00Z" }, now)).toBe(true);
    expect(activeRestriction({ isRestricted: true, restrictedUntil: null }, now)).toBe(true);
  });
  it("preserves server reason and expiry and rejects unrelated errors", () => {
    const body = { code: "USER_RESTRICTED", restrictionReason: "Repeated documented spam", restrictedUntil: "2026-12-27T12:00:00Z" };
    expect(restrictionFromError({ status: 403, body })).toMatchObject({ isRestricted: true, restrictionReason: body.restrictionReason, restrictedUntil: body.restrictedUntil });
    expect(restrictionFromError({ status: 403, body: { code: "USER_RESTRICTED", restrictionReason: null, restrictedUntil: null } })).toMatchObject({ restrictionReason: null, restrictedUntil: null });
    expect(restrictionFromError({ status: 403, body: { code: "USER_RESTRICTED" } })?.restrictedUntil).toBeUndefined();
    expect(restrictionFromError({ status: 403, body: { error: "FORBIDDEN" } })).toBeNull();
    expect(isRestrictionError({ status: 403, data: body })).toBe(true);
    expect(isRestrictionError({ status: 500, data: body })).toBe(false);
  });
  it("keeps support available and uses the notice instead of the native composer", () => {
    const web = source("../../../marketplace/src/components/RestrictionBanner.tsx");
    const native = source("../../../mobile/app/chat/[id].tsx");
    const middleware = source("../middlewares/auth.ts");
    const support = source("../routes/support.ts");
    expect(web).toContain('href="/support"');
    expect(web).toContain("account-restriction-reason");
    expect(native).toContain("<AccountRestrictionNotice");
    expect(native).toContain('router.push("/support")');
    expect(native).toContain("applyRestrictionError(e)");
    expect(middleware).toContain("restrictionReason: user.restrictionReason");
    expect(support).not.toContain("requireNotRestricted");
  });
  it("suspension leaves authentication available for explanation and review", () => {
    const admin = source("../routes/admin.ts");
    const handler = admin.slice(admin.indexOf('router.post("/admin/users/:id/restrict"'), admin.indexOf('router.post("/admin/users/:id/unrestrict"'));
    expect(handler).toContain("restrictionReason: explanation");
    expect(handler).not.toContain("tokenInvalidatedAt:");
  });
});
