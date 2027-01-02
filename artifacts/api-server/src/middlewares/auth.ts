import { Request, Response, NextFunction } from "express";
import { extractToken, hasFreshAdminMfa, verifyToken, type TokenPayload } from "../lib/auth";
import { db, usersTable, flexCardDebtsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

// Authentication state can change on any replica. Only reuse an identity
// already checked for this request, never a row from a previous request.
export async function loadAuthUser(userId: number): Promise<typeof usersTable.$inferSelect | undefined> {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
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
      /** Real account of an admin whose session still needs an authenticator check. */
      mfaPendingUser?: typeof usersTable.$inferSelect;
      /** Unix time of this session's last authenticator check. */
      mfaAt?: number;
      // Installed by the request logger middleware in app.ts.
      log?: any;
    }
  }
}

/**
 * Attach the session's account to the request. Admins and super admins act as
 * ordinary users until this session passes an authenticator check, so role
 * checks inside route handlers are covered as well as the guards below.
 */
export function attachSessionUser(
  req: Request,
  user: typeof usersTable.$inferSelect,
  payload: TokenPayload,
): void {
  req.userId = user.id;
  req.mfaAt = payload.mfaAt;
  req.mfaPendingUser = undefined;
  req.user = user;
  if (hasRole(user, "admin") && !hasFreshAdminMfa(payload)) {
    req.mfaPendingUser = user;
    req.user = { ...user, role: "user", isAdmin: false, isSuperAdmin: false };
  }
}

/** 403 for a failed staff check; tells clients when an authenticator check would fix it. */
function denyStaff(req: Request, res: Response, error: string): void {
  if (req.mfaPendingUser) {
    res.status(403).json({ error: "Two-step verification is required for admin access", code: "admin_mfa_required" });
    return;
  }
  res.status(403).json({ error });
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
    res.status(403).json({ error: "Your account has been suspended. Contact support for help.", suspended: true });
    return;
  }
  if (user.tokenInvalidatedAt) {
    const invalidatedAtMs = new Date(user.tokenInvalidatedAt).getTime();
    const tokenIssuedAtMs = payload.iat * 1000;
    if (tokenIssuedAtMs < invalidatedAtMs) {
      res.status(401).json({ error: "Token has been invalidated" });
      return;
    }
  }
  if (req.user !== user) attachSessionUser(req, user, payload);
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
      const user = req.user && req.userId === payload.userId ? req.user : await loadAuthUser(payload.userId);
      if (user && !user.isBanned) {
        if (!user.tokenInvalidatedAt || payload.iat * 1000 >= new Date(user.tokenInvalidatedAt).getTime()) {
          if (req.user !== user) attachSessionUser(req, user, payload);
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
      denyStaff(req, res, "Admin access required");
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
      denyStaff(req, res, "Super Admin access required");
      return;
    }
    next();
  });
}

export type Role = "user" | "support" | "moderator" | "admin" | "superadmin";

type RoleFlags = { role?: string | null; isSuperAdmin?: boolean; isAdmin?: boolean };
export function getRole(user: RoleFlags | undefined | null): Role {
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

export function hasRole(user: RoleFlags | undefined | null, min: Role): boolean {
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
        denyStaff(req, res, `${min} access required`);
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

/** Staff who may set up or pass the authenticator check, before it has been passed. */
export async function requireMfaStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, async () => {
    const account = req.mfaPendingUser ?? req.user;
    if (!hasRole(account, "moderator") || isAdminAccessSuspended(account)) {
      res.status(403).json({ error: "moderator access required" });
      return;
    }
    next();
  });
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
    // This is the authenticated user's own moderation notice, never a public profile.
    res.status(403).json({
      error: "USER_RESTRICTED", code: "USER_RESTRICTED",
      restrictionReason: user.restrictionReason?.trim().slice(0, 500) || null,
      restrictedUntil: user.restrictedUntil?.toISOString() ?? null,
    });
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
      denyStaff(req, res, "Access denied: financial admin access required");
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
