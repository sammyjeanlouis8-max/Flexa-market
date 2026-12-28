/**
 * Flexa Wholesale public launch gate.
 *
 * true  → browse available to everyone (including guests)
 * false → authenticated staff only: Super Admin, Admin, Moderator
 *
 * Keep in sync with marketplace + api-server `WHOLESALE_PUBLIC_LAUNCH`.
 * Seller writes still require authentication + ownership checks on the API.
 */
export const WHOLESALE_PUBLIC_LAUNCH = true;

export type WholesaleUser = {
  isSuperAdmin?: boolean;
  isAdmin?: boolean;
  role?: string | null;
} | null | undefined;

function staffRole(user: WholesaleUser): string {
  return String(user?.role ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

/**
 * Menu + /wholesale module access.
 * When public launch is on, guests and regular users may browse.
 */
export function canAccessWholesale(user: WholesaleUser): boolean {
  if (WHOLESALE_PUBLIC_LAUNCH) return true;
  if (!user) return false;
  if (user.isSuperAdmin || user.isAdmin) return true;
  const role = staffRole(user);
  return role === "superadmin" || role === "admin" || role === "moderator";
}

/** Admin / Super Admin Wholesale ops — never for ordinary buyers/sellers. */
export function canAccessWholesaleAdmin(user: WholesaleUser): boolean {
  if (!user) return false;
  const role = staffRole(user);
  if (role === "moderator" || role === "support") return false;
  if (user.isSuperAdmin || user.isAdmin) return true;
  return role === "superadmin" || role === "admin";
}
