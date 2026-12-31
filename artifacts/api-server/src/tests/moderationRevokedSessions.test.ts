import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateToken } from "../lib/auth";
import { requireAuth } from "../middlewares/auth";

const admin = readFileSync(resolve(__dirname, "../routes/admin.ts"), "utf8");
const fraud = readFileSync(resolve(__dirname, "../routes/fraud.ts"), "utf8");
const segment = (src: string, from: string, to: string) => {
  const start = src.indexOf(from);
  const end = src.indexOf(to, start + from.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
};

afterEach(() => vi.useRealTimers());

describe("moderation does not resurrect invalidated sessions", () => {
  it("preserves previous revocation on admin unban", () => {
    const route = segment(admin, 'router.post("/admin/users/:id/unban"', 'router.post("/admin/users/:id/restrict"');
    expect(route).toMatch(/isBanned:\s*false/);
    expect(route).not.toMatch(/tokenInvalidatedAt\s*:/);
  });
  it("preserves previous revocation on fraud-console unban", () => {
    const route = segment(fraud, 'case "unban":', 'case "flag":');
    expect(route).toMatch(/isBanned:\s*false/);
    expect(route).not.toMatch(/tokenInvalidatedAt\s*:/);
  });
  it("lifting the restriction does not reset either the ban or session cutoff", () => {
    const route = segment(admin, 'router.post("/admin/users/:id/unrestrict"', '// ── Admin / Moderator Suspension');
    expect(route).toMatch(/isRestricted:\s*false/);
    expect(route).not.toMatch(/isBanned\s*:|tokenInvalidatedAt\s*:/);
  });
  it("protected requests still reject an old token after unban and accept a new login", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T10:00:00Z"));
    const old = generateToken(71);
    const invalidatedAt = new Date("2026-12-25T10:00:02Z");
    vi.setSystemTime(new Date("2026-12-25T10:00:05Z"));
    const fresh = generateToken(71);
    const user = { id: 71, isBanned: false, tokenInvalidatedAt: invalidatedAt };
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const oldNext = vi.fn();
    await requireAuth({ headers: { authorization: `Bearer ${old}` }, user, userId: 71 } as any, res as any, oldNext);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(oldNext).not.toHaveBeenCalled();
    const newNext = vi.fn();
    await requireAuth({ headers: { authorization: `Bearer ${fresh}` }, user, userId: 71 } as any, res as any, newNext);
    expect(newNext).toHaveBeenCalledOnce();
  });
});
