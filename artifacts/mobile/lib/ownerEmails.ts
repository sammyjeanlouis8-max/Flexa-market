/**
 * Owner Super Admin emails — mirror api-server/src/lib/superAdmins.ts.
 * Used only to elevate client UI flags when /auth/me lags a drifted DB row.
 * API remains the security boundary.
 */
export const OWNER_SUPER_ADMIN_EMAILS: readonly string[] = [
  "sammyjeanlouis8@gmail.com",
  "alexissheelove7@gmail.com",
];

const NORMALIZED = new Set(
  OWNER_SUPER_ADMIN_EMAILS.map((e) => e.trim().toLowerCase()),
);

export function isOwnerSuperAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return NORMALIZED.has(email.trim().toLowerCase());
}
