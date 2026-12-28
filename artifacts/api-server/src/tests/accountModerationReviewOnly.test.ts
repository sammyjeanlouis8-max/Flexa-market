import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { parseAccountModerationReason } from "../lib/accountModerationReason";

const { select, update, set, execute } = vi.hoisted(() => {
  const set = vi.fn();
  const select = vi.fn();
  const update = vi.fn(() => ({ set }));
  const execute = vi.fn();
  return { select, update, set, execute };
});
vi.mock("@workspace/db", () => ({
  db: { select, update, execute },
  usersTable: { id: "id", isBanned: "is_banned", isRestricted: "is_restricted", flagReason: "flag_reason", isTrusted: "is_trusted", isAdmin: "is_admin", isSuperAdmin: "is_super_admin", isAdminSuspended: "is_admin_suspended" },
  notificationsTable: {},
}));
vi.mock("../lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
import { applyRiskActions } from "../lib/fraudEngine";
const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("account moderation requires a human decision", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    select.mockImplementation(() => ({ from: () => ({ where: async () => [{ isBanned: false, isRestricted: false, isTrusted: false, isAdmin: false, isSuperAdmin: false }] }) }));
    set.mockReturnValue({ where: async () => [] });
    // Existing open alert: skip duplicate notifications.
    execute.mockResolvedValue({ rows: [{ id: 1 }] });
  });
  it.each(["medium", "high", "critical"] as const)("risk level %s only flags an account", async level => {
    await applyRiskActions(99, level === "medium" ? 40 : level === "high" ? 70 : 100, level);
    expect(update).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledTimes(1);
    const changes = set.mock.calls[0][0];
    expect(changes.isFlagged).toBe(true);
    expect(changes.flagReason).toBeDefined();
    expect(changes).not.toHaveProperty("isBanned");
    expect(changes).not.toHaveProperty("isRestricted");
    expect(changes).not.toHaveProperty("tokenInvalidatedAt");
  });
  it.each(["isBanned", "isRestricted", "isTrusted", "isAdmin", "isSuperAdmin"])("does not change protected account: %s", async field => {
    select.mockImplementation(() => ({ from: () => ({ where: async () => [{ [field]: true }] }) }));
    await applyRiskActions(1, 100, "critical");
    expect(update).not.toHaveBeenCalled();
  });
  it("rejects missing, generic, category-only and oversized reasons", () => {
    for (const v of [null, "", "spam", "fraud", "other", "Banned from native Flexa Control", "Restricted from native Flexa Control", "a".repeat(501)]) {
      expect(parseAccountModerationReason(v)).toBeNull();
    }
    expect(parseAccountModerationReason("fraud", "Documented repeated unauthorized transactions")).toBe("fraud: Documented repeated unauthorized transactions");
    expect(parseAccountModerationReason("Documented repeated abusive messages")).toBe("Documented repeated abusive messages");
  });
  it("AI Guardian only creates flags and preserves prior human enforcement", () => {
    const code = source("../lib/ai-guardian.ts");
    expect(code).toContain('isFlagged: true');
    expect(code).toContain("user.isBanned || user.isRestricted");
    expect(code).toContain('d.action === "flag" || d.action === "restrict"');
    expect(code).not.toMatch(/isBanned:\s*true|isRestricted:\s*true|is_restricted\s*=\s*true|is_banned\s*=\s*true/);
    expect(code).toContain("INSERT INTO ai_guardian_decisions");
  });
  it("new payment disputes keep recovery protections but do not suspend accounts", () => {
    const file = source("../routes/stripeCheckout.ts");
    const code = file.slice(file.indexOf("async function handleDisputeCreated"), file.indexOf("async function handleDisputeClosed"));
    expect(code).toContain("is_flagged = true");
    expect(code).toContain("chargeback_review");
    expect(code).toContain("wallet_debited_usd");
    expect(code).toContain("outstanding_debt_usd");
    expect(code).toContain("upsertSettlementRecoveryReservationInTransaction");
    expect(code).not.toMatch(/is_restricted\s*=\s*true|is_banned\s*=\s*true|user_restricted\s*=\s*true/);
  });
  it("manual API actions validate a reason and store the full suspension explanation", () => {
    const code = source("../routes/admin.ts");
    const ban = code.slice(code.indexOf('router.post("/admin/users/:id/ban"'), code.indexOf('router.post("/admin/users/:id/unban"'));
    const suspend = code.slice(code.indexOf('router.post("/admin/users/:id/restrict"'), code.indexOf('router.post("/admin/users/:id/unrestrict"'));
    expect(ban).toContain("parseAccountModerationReason");
    expect(ban).toContain("flagReason: reason");
    expect(suspend).toContain("parseAccountModerationReason");
    expect(suspend).toContain("restrictionReason: explanation");
    expect(suspend).toContain("durationDays < 1");
    expect(suspend).toContain("userRestrictionsTable");
  });
});
