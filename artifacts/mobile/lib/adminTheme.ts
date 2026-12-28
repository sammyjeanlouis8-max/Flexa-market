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
      faint: "#536071",
      header: "#0F3D2E",
      tab: "#111827",
      chip: "#1F2937",
      input: "#0B1220",
    };
  }
  return {
    bg: "#FAFBFB",
    card: "#FFFFFF",
    border: "#DCE3E4",
    text: "#0B1220",
    muted: "#536071",
    faint: "#94A3B8",
    header: "#146C43",
    tab: "#FFFFFF",
    chip: "#EEF2F3",
    input: "#FFFFFF",
  };
}

export const ADMIN_MODULE_GROUPS: { title: string; slugs: string[] }[] = [
  { title: "People", slugs: ["access", "users", "team", "security", "flagged", "activity", "sellers"] },
  { title: "Commerce", slugs: ["listings", "deliveries", "stripe-payments", "refunds", "finance", "rates", "vip"] },
  { title: "Catalog", slugs: ["moderation", "signalements", "boosts", "promo-videos", "wholesale", "beauty", "services", "autoparts", "restaurants"] },
  { title: "Fulfillment", slugs: ["delivery-live", "driver-applications"] },
  { title: "Support", slugs: ["support", "live-support", "reports", "appeals", "operations"] },
  { title: "Platform", slugs: ["push-notifications", "search", "system-health", "audit-logs", "actions", "ai", "emergency", "mfa", "tv", "music", "broadcast-email", "broadcast-sms"] },
];
