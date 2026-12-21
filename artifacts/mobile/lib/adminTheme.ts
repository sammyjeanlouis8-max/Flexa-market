export type AdminSurface = {
  bg: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  faint: string;
  header: string;
  tab: string;
  chip: string;
  input: string;
};

export function adminSurface(isDark: boolean): AdminSurface {
  if (isDark) {
    return {
      bg: "#0B1220",
      card: "#111827",
      border: "#1F2937",
      text: "#F8FAFC",
      muted: "#94A3B8",
      faint: "#64748B",
      header: "#0F3D2E",
      tab: "#111827",
      chip: "#1F2937",
      input: "#0F172A",
    };
  }
  return {
    bg: "#F4F7F6",
    card: "#FFFFFF",
    border: "#E2E8F0",
    text: "#0F172A",
    muted: "#64748B",
    faint: "#94A3B8",
    header: "#146C43",
    tab: "#FFFFFF",
    chip: "#F1F5F9",
    input: "#FFFFFF",
  };
}

export const ADMIN_MODULE_GROUPS: { title: string; slugs: string[] }[] = [
  { title: "People", slugs: ["users", "team", "flagged", "activity", "sellers"] },
  { title: "Catalog", slugs: ["listings", "moderation", "signalements", "boosts", "promo-videos", "wholesale", "beauty", "services", "autoparts", "restaurants"] },
  { title: "Finans", slugs: ["commissions", "stripe-payments", "refunds", "finance", "rates", "vip"] },
  { title: "Fulfillment", slugs: ["deliveries", "delivery-live", "driver-applications"] },
  { title: "Support", slugs: ["support", "live-support", "reports", "appeals", "operations"] },
  { title: "Platform", slugs: ["push-notifications", "search", "system-health", "security", "audit-logs", "actions", "ai", "emergency", "mfa", "tv", "music", "broadcast-email", "broadcast-sms"] },
];
