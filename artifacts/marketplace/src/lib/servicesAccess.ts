import type { ScopeUser } from "@/lib/adminCountryAccess";

/**
 * Flexa Services public launch gate.
 *
 * true  → visible to everyone (guests may browse; auth for protected ops)
 * false → Super Admin ONLY (not Admin / Moderator)
 *
 * Keep in sync with api-server + mobile `SERVICES_PUBLIC_LAUNCH`.
 */
export const SERVICES_PUBLIC_LAUNCH = true;

function roleOf(user: ScopeUser): string {
  return String(user?.role ?? "").trim().toLowerCase().replace(/[\s-_]+/g, "");
}

/** Menu + /services access. */
export function canAccessServices(user: ScopeUser | null | undefined): boolean {
  if (SERVICES_PUBLIC_LAUNCH) return true;
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  return roleOf(user) === "superadmin";
}
