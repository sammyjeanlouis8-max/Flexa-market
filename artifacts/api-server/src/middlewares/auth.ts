import { Request, Response, NextFunction } from "express";
import { extractToken, verifyToken } from "../lib/auth";
import { db, usersTable, flexCardDebtsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

// ─── Short-lived auth user cache ─────────────────────────────────────────────
// Collapses duplicate SELECTs when profileCompletionGuard + requireAuth both
// authenticate the same request (or rapid sequential requests). TTL is short so
// ban/tokenInvalidatedAt still take effect quickly. Not a security boundary —
// JWT + ban/tokenInvalidatedAt checks still run on every request.
type CachedUser = typeof usersTable.$inferSelect;
const authUserCache = new Map<number, { user: CachedUser; expiresAt: number }>();
const AUTH_USER_CACHE_TTL_MS = 8_000;
const AUTH_USER_CACHE_MAX = 5_000;

function getCachedAuthUser(userId: number): CachedUser | null {
  const hit = authUserCache.get(userId);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    authUserCache.delete(userId);
    return null;
  }
  return hit.user;
}

function setCachedAuthUser(user: CachedUser): void {
  if (authUserCache.size >= AUTH_USER_CACHE_MAX) {
    // Drop oldest ~10% opportunistically
    let i = 0;
    const drop = Math.ceil(AUTH_USER_CACHE_MAX * 0.1);
    for (const key of authUserCache.keys()) {
      authUserCache.delete(key);
      if (++i >= drop) break;
    }
  }
  authUserCache.set(user.id, { user, expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS });
}

/** Invalidate after ban / password reset / profile mutations that affect auth. */
export function invalidateAuthUserCache(userId: number): void {
  authUserCache.delete(userId);
}

export async function loadAuthUser(userId: number): Promise<CachedUser | undefined> {
  const cached = getCachedAuthUser(userId);
  if (cached) return cached;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (user) setCachedAuthUser(user);
  return user;
}

// ─── Online presence (in-memory) ─────────────────────────────────────────────
// Any authenticated request marks the user as "online" for the next 5 minutes.
const lastSeen = new Map<number, number>();
const ONLINE_WINDOW_MS = 5 * 60 * 1000;

export function markSeen(userId: number): void {
  lastSeen.set(userId, Date.now());
  // Opportunistic cleanup to keep the map small
  if (lastSeen.size > 10000) {
    const cutoff = Date.now() - ONLINE_WINDOW_MS;
    for (const [id, ts] of lastSeen) if (ts < cutoff) lastSeen.delete(id);
  }
}

export function getOnlineUserCount(): number {
  const cutoff = Date.now() - ONLINE_WINDOW_MS;
  let n = 0;
  for (const ts of lastSeen.values()) if (ts >= cutoff) n++;
  return n;
}

declare global {
  namespace Express {
    interface Request {
      userId?: number;
      user?: typeof usersTable.$inferSelect;
      // Installed by the request logger middleware in app.ts.
      log?: any;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req.headers.authorization);
  if (!token) { res.status(401).json({ error: "Unauthorized" }); return; }
  const payload = verifyToken(token);
  if (!payload) { res.status(401).json({ error: "Invalid token" }); return; }
  // Reuse user already loaded by profileCompletionGuard on this request.
  let user = (req.user && req.userId === payload.userId) ? req.user : undefined;
  if (!user) user = await loadAuthUser(payload.userId);
  if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (user.isBanned) {
    invalidateAuthUserCache(user.id);
    res.status(403).json({ error: "Your account has been suspended. Contact support for help.", suspended: true });
    return;
  }
  if (user.tokenInvalidatedAt) {
    const invalidatedAtMs = new Date(user.tokenInvalidatedAt).getTime();
    const tokenIssuedAtMs = payload.iat * 1000;
    if (tokenIssuedAtMs < invalidatedAtMs) {
      invalidateAuthUserCache(user.id);
      res.status(401).json({ error: "Token has been invalidated" });
      return;
    }
  }
  req.userId = user.id;
  req.user = user;
  // Auto-detect preferred language for existing users who never set one.
  // Same logic as login — fire-and-forget so it never delays the request.
  markSeen(user.id);
  next();
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req.headers.authorization);
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      const user = await loadAuthUser(payload.userId);
      if (user && !user.isBanned) {
        if (!user.tokenInvalidatedAt || payload.iat * 1000 >= new Date(user.tokenInvalidatedAt).getTime()) {
          req.userId = user.id;
          req.user = user;
          markSeen(user.id);
        }
      }
    }
  }
  next();
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, async () => {
    const role = getRole(req.user);
    if (role !== "admin" && role !== "superadmin") {
      res.status(403).json({ error: "Admin access required" });
      return;
    }
    if ((req.user as any)?.isAdminSuspended && !req.user?.isSuperAdmin) {
      const until = (req.user as any)?.adminSuspendedUntil;
      if (!until || new Date(until) > new Date()) {
        res.status(403).json({ error: "Admin account suspended", suspended: true, until: until ?? null });
        return;
      }
    }
    next();
  });
}

export async function requireSuperAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, async () => {
    // Use canonical getRole so admin+isSuperAdmin elevates, but moderator/support
    // with a stale isSuperAdmin flag cannot pass (see rbacGuards.test).
    if (getRole(req.user) !== "superadmin") {
      res.status(403).json({ error: "Super Admin access required" });
      return;
    }
    next();
  });
}

export type Role = "user" | "support" | "moderator" | "admin" | "superadmin";

type RoleFields = { role?: string | null; isAdmin?: boolean; isSuperAdmin?: boolean };

export function getRole(user: RoleFields | undefined | null): Role {
  if (!user) return "user";
  const r = (user.role || "user") as Role;
  // Moderator/support stay pinned — never elevate via legacy flags.
  if (r === "moderator" || r === "support") return r;
  // Super Admin: explicit role or flag (also elevates stale role=admin + isSuperAdmin).
  if (user.isSuperAdmin || r === "superadmin") return "superadmin";
  if (r === "admin") return "admin";
  if (user.isAdmin) return "admin";
  return "user";
}

const ROLE_RANK: Record<Role, number> = { user: 0, support: 1, moderator: 2, admin: 3, superadmin: 4 };

export function hasRole(user: RoleFields | undefined | null, min: Role): boolean {
  return ROLE_RANK[getRole(user)] >= ROLE_RANK[min];
}

export function isAdminAccessSuspended(user: typeof usersTable.$inferSelect | undefined | null): boolean {
  if (!user || getRole(user) === "superadmin" || !(user as any).isAdminSuspended) return false;
  const until = (user as any).adminSuspendedUntil;
  return !until || new Date(until) > new Date();
}

export function hasFinanceAdminAccess(user: typeof usersTable.$inferSelect | undefined | null): boolean {
  if (!user || isAdminAccessSuspended(user)) return false;
  const role = getRole(user);
  if (role === "superadmin") return true;
  return role === "admin" && !!user.isAdmin;
}

export function requireRole(min: Role) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    await requireAuth(req, res, async () => {
      if (!hasRole(req.user, min)) {
        res.status(403).json({ error: `${min} access required` });
        return;
      }
      if (min !== "user" && isAdminAccessSuspended(req.user)) {
        const until = (req.user as any)?.adminSuspendedUntil;
        res.status(403).json({ error: "Admin account suspended", suspended: true, until: until ?? null });
        return;
      }
      next();
    });
  };
}

export const requireSupport = requireRole("support");
export const requireModerator = requireRole("moderator");

/**
 * requireNotRestricted — blocks restricted users from social actions.
 *
 * Must be placed AFTER requireAuth so that req.user is already populated.
 * If the restriction period has expired it is automatically lifted in the DB
 * and the request proceeds normally.
 *
 * Returns 403 with { code: "USER_RESTRICTED" } when active.
 */
export async function requireNotRestricted(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = req.user;
  if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }

  if (user.isRestricted) {
    if (user.restrictedUntil && new Date(user.restrictedUntil) <= new Date()) {
      await db.update(usersTable)
        .set({ isRestricted: false, restrictedUntil: null, restrictionReason: null })
        .where(eq(usersTable.id, user.id));
      next();
      return;
    }
    res.status(403).json({ error: "USER_RESTRICTED", code: "USER_RESTRICTED" });
    return;
  }
  next();
}

/**
 * requireFinanceAdmin — financial operations gate.
 *
 * Allows:  super_admin  OR  isAdmin=true with a non-support/non-moderator role.
 * Blocks:  support, moderator, and all regular users.
 *
 * Use on every endpoint that reads or writes financial data:
 *   cashout approvals, seller payout marking, fintech admin ops, etc.
 * Payment *config* (API keys, rates) must use requireSuperAdmin instead.
 */
export async function requireFinanceAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, async () => {
    if (!hasFinanceAdminAccess(req.user)) {
      res.status(403).json({ error: "Access denied: financial admin access required" });
      return;
    }
    next();
  });
}

/**
 * requireCardNotBlocked — Flex Card debt gate for OUTGOING money only.
 *
 * Must be placed AFTER requireAuth so req.user is populated. Apply ONLY to
 * money-OUT endpoints (spend, transfer, withdraw, buy, tip, boost payment).
 * NEVER apply to login, profile, browsing, selling, incoming money, history,
 * support, or the debt-repayment endpoint itself.
 *
 * Returns 403 with { code: "CARD_BLOCKED", debt } when the card is blocked.
 */
export async function requireCardNotBlocked(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = req.user;
  if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }

  if ((user as any).flexCardBlocked) {
    const [debt] = await db
      .select()
      .from(flexCardDebtsTable)
      .where(and(eq(flexCardDebtsTable.userId, user.id), eq(flexCardDebtsTable.status, "active")));
    res.status(403).json({
      error: "CARD_BLOCKED",
      code: "CARD_BLOCKED",
      debt: debt
        ? {
            referenceCode: debt.referenceCode,
            reason: debt.reason,
            outstandingUsd: debt.outstandingUsd,
            originalAmountUsd: debt.originalAmountUsd,
            deadline: debt.deadline,
          }
        : { outstandingUsd: (user as any).flexCardDebtUsd ?? 0 },
    });
    return;
  }
  next();
}
