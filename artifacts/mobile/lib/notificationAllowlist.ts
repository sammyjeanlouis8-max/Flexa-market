/**
 * Explicit allowlist of native Expo Router destinations for notification opens.
 * Arbitrary payload URLs never navigate unless they match one of these patterns.
 */

const ALLOWED: RegExp[] = [
  /^\/$/,
  /^\/notifications$/,
  /^\/inbox$/,
  /^\/orders$/,
  /^\/orders\/[1-9][0-9]*$/,
  /^\/sales$/,
  /^\/offers$/,
  /^\/listing\/[1-9][0-9]*$/,
  /^\/listing\/[1-9][0-9]*\?commentId=[1-9][0-9]*$/,
  /^\/sell-edit\/[1-9][0-9]*$/,
  /^\/my-listings$/,
  /^\/my-drafts$/,
  /^\/my-boosts$/,
  /^\/chat\/[1-9][0-9]*$/,
  /^\/shop\/[1-9][0-9]*$/,
  /^\/support$/,
  /^\/support\/[1-9][0-9]*$/,
  /^\/kyc$/,
  /^\/subscription$/,
  /^\/delivery-tracking$/,
  /^\/delivery-tracking\?id=[1-9][0-9]*$/,
  /^\/delivery\/job\/[1-9][0-9]*$/,
  /^\/driver-dashboard$/,
  /^\/driver-apply$/,
  /^\/driver-job$/,
  /^\/videos$/,
  /^\/videos\/watch\?id=[1-9][0-9]*$/,
  /^\/wholesale$/,
  /^\/wholesale\/notifications$/,
  /^\/wholesale\/disputes$/,
  /^\/wholesale\/orders\/[1-9][0-9]*$/,
  /^\/wholesale\/quotes\/[1-9][0-9]*$/,
  /^\/wholesale\/inquiries\/[1-9][0-9]*$/,
  /^\/restaurant\/my-orders$/,
  /^\/restaurant\/my-orders\?id=[1-9][0-9]*$/,
  /^\/restaurant\/owner\/orders$/,
  /^\/restaurant\/owner\/orders\?(?:rid=[1-9][0-9]*&)?id=[1-9][0-9]*$/,
  /^\/restaurant\/owner\/orders\?rid=[1-9][0-9]*$/,
  /^\/restaurant\/my-reservations$/,
  /^\/restaurant\/my-reservations\?id=[1-9][0-9]*$/,
  /^\/restaurant\/owner\/reservations$/,
  /^\/restaurant\/owner\/reservations\?(?:rid=[1-9][0-9]*&)?id=[1-9][0-9]*$/,
  /^\/restaurant\/owner\/reservations\?rid=[1-9][0-9]*$/,
  /^\/beauty\/my-appointments$/,
  /^\/beauty\/my-appointments\?id=[1-9][0-9]*$/,
  /^\/beauty\/center-calendar$/,
  /^\/beauty\/center-calendar\?(?:businessId=[1-9][0-9]*&)?id=[1-9][0-9]*$/,
  /^\/beauty\/center-calendar\?businessId=[1-9][0-9]*$/,
  /^\/services\/my-bookings$/,
  /^\/services\/my-bookings\?id=[1-9][0-9]*$/,
  /^\/services\/my-quotes$/,
  /^\/services\/center-calendar$/,
  /^\/services\/center-calendar\?(?:businessId=[1-9][0-9]*&)?id=[1-9][0-9]*$/,
  /^\/services\/center-calendar\?businessId=[1-9][0-9]*$/,
  /^\/autoparts$/,
  /^\/autoparts\/orders$/,
  /^\/autoparts\/offers$/,
  /^\/autoparts\/order\/[1-9][0-9]*$/,
  /^\/autoparts\/[1-9][0-9]*$/,
  /^\/admin$/,
  /^\/notification-open$/,
  /^\/notification-open\?.*$/,
  /^\/auth\/login$/,
];

export function isAllowlistedNativePath(path: string | null | undefined): boolean {
  if (!path || typeof path !== "string") return false;
  const trimmed = path.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return false;
  if (/^[a-z]+:/i.test(trimmed)) return false;
  if (trimmed.toLowerCase().includes("/music")) return false;
  return ALLOWED.some((re) => re.test(trimmed));
}

export function sanitizeNativePath(path: string | null | undefined): string | null {
  if (!path) return null;
  const trimmed = path.trim();
  return isAllowlistedNativePath(trimmed) ? trimmed : null;
}
