import { hasMinRole, type StaffRole } from "./adminAccess";
/**
 * Flexa Control module catalog — mirrors web Command Center + adminNav.
 * Routes are native `/admin/...` paths; permission keys match GET /admin/me.
 */
import { isFlexaTvEnabled } from "@/lib/flexaTvLaunch";

export type FeatherName =
  | "bell"
  | "credit-card"
  | "rotate-ccw"
  | "film"
  | "truck"
  | "headphones"
  | "users"
  | "shield"
  | "package"
  | "shopping-bag"
  | "flag"
  | "lock"
  | "zap"
  | "dollar-sign"
  | "refresh-cw"
  | "tv"
  | "music"
  | "star"
  | "repeat"
  | "smartphone"
  | "activity"
  | "trending-up"
  | "mail"
  | "message-circle"
  | "grid"
  | "box"
  | "bar-chart-2"
  | "send"
  | "globe"
  | "wifi"
  | "arrow-up-right"
  | "chevron-right"
  | "chevron-down"
  | "arrow-left"
  | "moon"
  | "sun"
  | "menu"
  | "layout"
  | "alert-circle"
  | "check-circle"
  | "file-text";

export type AdminModuleDef = {
  slug: string;
  title: string;
  desc: string;
  href: string;
  icon: FeatherName;
  color: string;
  /** Permission key from /admin/me; omit = any allowed staff */
  perm?: string;
  /** Minimum role beyond support gate */
  minRole?: "support" | "moderator" | "admin" | "superadmin";
  superAdminOnly?: boolean;
  hideFromModerator?: boolean;
  hideFromSupport?: boolean;
  /** Wallet / MonCash / FM Card ops stay on web — hide tiles from store binaries */
  hideInStoreBinary?: boolean;
};

export const COMMAND_MODULES: AdminModuleDef[] = [
  {
    slug: "push-notifications",
    title: "Push Notifications",
    desc: "Campaigns & alerts",
    href: "/admin/push-notifications",
    icon: "bell",
    color: "#059669",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "market-tax", title: "Tax configuration", desc: "Flexa Market",
    href: "/fulfillment?view=admin", icon: "file-text", color: "#146C43",
    minRole: "admin", hideFromModerator: true, hideFromSupport: true,
  },
  {
    slug: "commissions", title: "Komisyon ak frè", desc: "Lavant, pousantaj ak ranbousman",
    href: "/admin/commissions", icon: "dollar-sign", color: "#146C43",
    superAdminOnly: true, minRole: "admin", hideFromModerator: true, hideFromSupport: true,
  },
  {
    slug: "stripe-payments",
    title: "Stripe Payments",
    superAdminOnly: true,
    desc: "Charges & payouts",
    href: "/admin/stripe-transactions",
    icon: "credit-card",
    color: "#1E293B",
    perm: "payments",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "refunds",
    title: "Recorded refunds",
    desc: "Refund history by transaction",
    href: "/admin/refunds",
    icon: "rotate-ccw",
    color: "#7C3AED",
    perm: "refunds",
    minRole: "superadmin",
    superAdminOnly: true,
  },
  {
    slug: "promo-videos",
    title: "Promotional Videos",
    desc: "Discover & analytics",
    href: "/admin/promo-videos",
    icon: "film",
    color: "#DB2777",
    minRole: "admin",
    hideFromSupport: true,
  },
  {
    slug: "deliveries",
    title: "Deliveries",
    desc: "Drivers & tracking",
    href: "/admin/deliveries",
    icon: "truck",
    color: "#F97316",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "support",
    title: "Support & Tickets",
    desc: "Live help desk",
    href: "/admin/support",
    icon: "headphones",
    color: "#0EA5E9",
    perm: "reports",
  },
  {
    slug: "users",
    title: "Users",
    desc: "Accounts & roles",
    href: "/admin/users",
    icon: "users",
    color: "#0D9488",
    perm: "users",
    minRole: "admin",
    hideFromSupport: true,
  },
  {
    slug: "team",
    title: "Admin Team",
    desc: "Staff & scopes",
    href: "/admin/team",
    icon: "shield",
    color: "#6366F1",
    perm: "adminTeam",
    superAdminOnly: true,
  },
  {
    slug: "listings",
    title: "Listings",
    desc: "Catalog moderation",
    href: "/admin/listings",
    icon: "package",
    color: "#146C43",
    perm: "listings",
    minRole: "moderator",
    hideFromSupport: true,
  },
  {
    slug: "wholesale",
    title: "Flexa Wholesale",
    desc: "Wholesale products & sellers",
    href: "/admin/wholesale",
    icon: "box",
    color: "#0F766E",
    perm: "listings",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "beauty",
    title: "Séduire Beauty",
    desc: "Beauty businesses & reports",
    href: "/admin/beauty",
    icon: "star",
    color: "#DB2777",
    perm: "listings",
    minRole: "moderator",
    hideFromSupport: true,
  },
  {
    slug: "services",
    title: "Flexa Services",
    desc: "Local & digital services",
    href: "/admin/services",
    icon: "layout",
    color: "#0284C7",
    perm: "listings",
    superAdminOnly: true,
    hideFromSupport: true,
  },
  {
    slug: "autoparts",
    title: "Flexa Auto Parts",
    desc: "Stores & catalog moderation",
    href: "/admin/autoparts",
    icon: "truck",
    color: "#EA580C",
    perm: "listings",
    minRole: "moderator",
    hideFromSupport: true,
  },
  {
    slug: "restaurants",
    title: "Flexa Restaurant",
    desc: "Restaurants, identity & suspend",
    href: "/admin/restaurants",
    icon: "shopping-bag",
    color: "#B45309",
    perm: "listings",
    superAdminOnly: true,
    hideFromSupport: true,
  },
  {
    slug: "ai",
    title: "AI Control",
    desc: "Gemini status, usage, search IQ",
    href: "/admin/ai",
    icon: "activity",
    color: "#4F46E5",
    superAdminOnly: true,
  },
  {
    slug: "operations",
    title: "Operations",
    desc: "Queue & appeals",
    href: "/admin/operations",
    icon: "shopping-bag",
    color: "#D97706",
    minRole: "moderator",
    hideFromSupport: true,
  },
  {
    slug: "search",
    title: "Global Search",
    desc: "Users, listings, orders, deliveries",
    href: "/admin/search",
    icon: "activity",
    color: "#0F766E",
    minRole: "moderator",
  },
  {
    slug: "system-health",
    title: "System Health",
    desc: "DB, providers, queues",
    href: "/admin/system-health",
    icon: "activity",
    color: "#059669",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "emergency",
    title: "Emergency",
    desc: "Kill-switches",
    href: "/admin/emergency",
    icon: "alert-circle",
    color: "#B91C1C",
    superAdminOnly: true,
  },
  {
    slug: "mfa",
    title: "Staff MFA",
    desc: "Authenticator enrollment",
    href: "/admin/mfa",
    icon: "lock",
    color: "#475569",
    minRole: "moderator",
  },
  {
    slug: "finance",
    title: "Finance reconciliation",
    desc: "Buckets + CSV export",
    href: "/admin/finance",
    icon: "dollar-sign",
    color: "#0F766E",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "delivery-live",
    title: "Livrezon live",
    desc: "Active deliveries ops",
    href: "/admin/delivery-live",
    icon: "truck",
    color: "#EA580C",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "audit-logs",
    title: "Audit logs",
    desc: "Staff action trail",
    href: "/admin/audit-logs",
    icon: "file-text",
    color: "#334155",
    minRole: "admin",
  },
];

export const MORE_MODULES: AdminModuleDef[] = [
  ...COMMAND_MODULES,
  {
    slug: "signalements",
    title: "Signalements",
    desc: "Annonces · Vidéos · Avis",
    href: "/admin/signalements",
    icon: "flag",
    color: "#D97706",
    perm: "reports",
    minRole: "moderator",
    hideFromSupport: true,
  },
  {
    slug: "moderation",
    title: "Moderation",
    desc: "Pending listing review queue",
    href: "/admin/moderation",
    icon: "shield",
    color: "#DC2626",
    perm: "moderation",
    minRole: "moderator",
    hideFromSupport: true,
  },
  {
    slug: "security",
    title: "Security",
    desc: "Logs & access audit",
    href: "/admin/security",
    icon: "lock",
    color: "#475569",
    perm: "logs",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "boosts",
    title: "Boosts",
    desc: "Boost approvals",
    href: "/admin/boosts",
    icon: "zap",
    color: "#CA8A04",
    perm: "boosts",
    minRole: "admin",
    hideFromSupport: true,
  },
  {
    slug: "driver-applications",
    title: "Driver Applications",
    desc: "View and manage driver applications",
    href: "/admin/driver-applications",
    icon: "truck",
    color: "#EA580C",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "agent-applications",
    title: "Agent Applications",
    desc: "View and manage agent applications",
    href: "/admin/agent-applications",
    icon: "shield",
    color: "#7C3AED",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
    hideInStoreBinary: true,
  },
  {
    slug: "loans",
    title: "Loan Requests",
    desc: "View all loan requests",
    href: "/admin/loans",
    icon: "dollar-sign",
    color: "#0F766E",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
    hideInStoreBinary: true,
  },
  {
    slug: "rates",
    title: "Rates",
    desc: "HTG and DOP rate updates",
    href: "/admin/rates",
    icon: "refresh-cw",
    color: "#146C43",
    superAdminOnly: true,
  },
  ...(isFlexaTvEnabled()
    ? [
        {
          slug: "tv",
          title: "Flexa TV",
          desc: "Programs, films, series, schedule",
          href: "/admin/tv",
          icon: "tv" as FeatherName,
          color: "#7E22CE",
          minRole: "admin" as const,
          hideFromModerator: true,
          hideFromSupport: true,
        },
      ]
    : []),
  {
    slug: "music",
    title: "Flexa Music",
    desc: "Songs, albums, genres",
    href: "/admin/music",
    icon: "music",
    color: "#DB2777",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "vip",
    title: "Flexa VIP",
    desc: "Monthly subscribers",
    href: "/admin/vip-subscriptions",
    icon: "star",
    color: "#D97706",
    minRole: "superadmin",
    superAdminOnly: true,
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "flex-card",
    title: "Flex Card Debt",
    desc: "Block, manage & track FM card debts",
    href: "/admin/flex-card",
    icon: "credit-card",
    color: "#6D28D9",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
    hideInStoreBinary: true,
  },
  {
    slug: "transactions",
    title: "Transactions",
    desc: "Balances & history per user",
    href: "/admin/transactions",
    icon: "repeat",
    color: "#0F766E",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
    hideInStoreBinary: true,
  },
  {
    slug: "moncash",
    title: "MonCash Transactions",
    desc: "Monitor Haiti wallet payments",
    href: "/admin/moncash-transactions",
    icon: "smartphone",
    color: "#EA580C",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
    hideInStoreBinary: true,
  },
  {
    slug: "actions",
    title: "Admin Actions",
    desc: "Live feed of admin & moderator actions",
    href: "/admin/actions",
    icon: "activity",
    color: "#DC2626",
    perm: "logs",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "activity",
    title: "Activity",
    desc: "User activity — past & real-time",
    href: "/admin/activity",
    icon: "trending-up",
    color: "#0284C7",
    minRole: "admin",
    hideFromModerator: true,
    hideFromSupport: true,
  },
  {
    slug: "broadcast-email",
    title: "Broadcast Email",
    desc: "Email all users",
    href: "/admin/broadcast-email",
    icon: "mail",
    color: "#DB2777",
    superAdminOnly: true,
  },
  {
    slug: "broadcast-sms",
    title: "Broadcast SMS",
    desc: "SMS via Twilio",
    href: "/admin/broadcast-sms",
    icon: "message-circle",
    color: "#0891B2",
    superAdminOnly: true,
  },
  {
    slug: "reports",
    title: "Reports",
    desc: "User reports queue",
    href: "/admin/reports",
    icon: "alert-circle",
    color: "#DC2626",
    perm: "reports",
    minRole: "moderator",
  },
  {
    slug: "appeals",
    title: "Appeals",
    desc: "Ban & restriction appeals",
    href: "/admin/appeals",
    icon: "check-circle",
    color: "#D97706",
    minRole: "moderator",
    hideFromSupport: true,
  },
  {
    slug: "flagged",
    title: "Flagged Users",
    desc: "Banned, restricted & flagged accounts",
    href: "/admin/flagged",
    icon: "flag",
    color: "#B91C1C",
    perm: "users",
    minRole: "moderator",
    hideFromSupport: true,
  },
  {
    slug: "live-support",
    title: "Live Support",
    desc: "Live chat inbox",
    href: "/admin/live-support",
    icon: "headphones",
    color: "#0284C7",
    perm: "reports",
  },
];

export const BOTTOM_TABS = [
  { id: "dashboard", label: "Dashboard", icon: "grid" as FeatherName, href: "/admin" },
  { id: "orders", label: "Orders", icon: "box" as FeatherName, href: "/admin/orders" },
  { id: "payments", label: "Payments", icon: "credit-card" as FeatherName, href: "/admin/payments" },
  { id: "analytics", label: "Analytics", icon: "bar-chart-2" as FeatherName, href: "/admin/analytics" },
  { id: "more", label: "More", icon: "grid" as FeatherName, href: "/admin/more" },
] as const;

export function moduleVisible(
  mod: AdminModuleDef,
  role: StaffRole,
  can: (p: string) => boolean,
  isSuper: boolean,
): boolean {
  if (mod.hideInStoreBinary) return false;
  if (mod.superAdminOnly && !isSuper) return false;
  if (mod.hideFromModerator && role === "moderator") return false;
  if (mod.hideFromSupport && role === "support") return false;
  if (mod.minRole && !hasMinRole({ role }, mod.minRole)) return false;
  if (mod.perm && !can(mod.perm) && !isSuper) return false;
  return true;
}


export function adminPathAllowed(path: string, role: StaffRole, can: (permission: string) => boolean) {
  if (role === "user") return false;
  if (path === "/admin" || path === "/admin/more") return true;
  if (path === "/admin/payments") return role === "superadmin" || (role === "admin" && can("payments"));
  if (path === "/admin/orders" || path === "/admin/analytics") return hasMinRole({role}, "admin");
  const entry = MORE_MODULES.find(m => m.href === path);
  return !!entry && moduleVisible(entry, role, can, role === "superadmin");
}
