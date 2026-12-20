import type { LucideIcon } from "lucide-react";
import { isFlexaTvEnabled } from "@/lib/flexaTvLaunch";
import {
  LayoutDashboard,
  Users,
  Shield,
  Package,
  Flag,
  Truck,
  Landmark,
  CreditCard,
  Wallet,
  BarChart3,
  Settings,
  MessageSquare,
  Radio,
  Music2,
  Tv,
  Activity,
  ClipboardList,
  AlertTriangle,
  Crown,
  Briefcase,
  Banknote,
  FileWarning,
  Eye,
  ShieldCheck,
  KeyRound,
  Headphones,
  Search,
  HeartPulse,
  Siren,
  FileSpreadsheet,
  UtensilsCrossed,
  Scissors,
  Car,
  Boxes,
  Wrench,
  Brain,
  Images,
} from "lucide-react";

export type AdminNavItem = {
  titleKey: string;
  href: string;
  /** If set, only show for super admin */
  superAdminOnly?: boolean;
  /** Hide from moderators */
  hideFromModerator?: boolean;
  icon: LucideIcon;
};

export type AdminNavGroup = {
  labelKey: string;
  items: AdminNavItem[];
};

/** Enterprise admin IA — dedicated routes for primary sections. */
export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    labelKey: "adminNav.groupOverview",
    items: [
      { titleKey: "adminNav.dashboard", href: "/admin", icon: LayoutDashboard },
      { titleKey: "adminNav.operations", href: "/admin/operations", icon: ClipboardList },
      { titleKey: "admin.tabAppeals", href: "/admin/appeals", icon: ShieldCheck },
      { titleKey: "adminNav.activity", href: "/admin/activity", icon: Activity, hideFromModerator: true },
      { titleKey: "adminNav.actions", href: "/admin/actions", icon: Shield, hideFromModerator: true },
    ],
  },
  {
    labelKey: "adminNav.groupPeople",
    items: [
      { titleKey: "adminNav.users", href: "/admin/users", icon: Users, hideFromModerator: true },
      { titleKey: "adminNav.admins", href: "/admin/team", icon: Crown, superAdminOnly: true },
      { titleKey: "adminNav.flagged", href: "/admin/flagged", icon: AlertTriangle },
      { titleKey: "adminNav.support", href: "/admin/support", icon: MessageSquare },
      { titleKey: "adminNav.liveSupport", href: "/admin/live-support", icon: Headphones },
      { titleKey: "adminNav.security", href: "/admin/security", icon: KeyRound, hideFromModerator: true },
    ],
  },
  {
    labelKey: "adminNav.groupCatalog",
    items: [
      { titleKey: "adminNav.listings", href: "/admin/listings", icon: Package },
      { titleKey: "adminNav.homeBanners", href: "/admin/home-banners", icon: Images, superAdminOnly: true },
      { titleKey: "adminNav.moderation", href: "/admin/moderation", icon: Flag },
      { titleKey: "adminNav.bulkModeration", href: "/admin/moderation/bulk", icon: ClipboardList },
      { titleKey: "adminNav.reports", href: "/admin/reports", icon: FileWarning },
      { titleKey: "adminNav.views", href: "/admin?tab=views", icon: Eye, superAdminOnly: true },
    ],
  },
  {
    labelKey: "adminNav.groupModules",
    items: [
      { titleKey: "adminNav.restaurants", href: "/admin/restaurants", icon: UtensilsCrossed, hideFromModerator: true },
      { titleKey: "adminNav.beauty", href: "/admin/beauty", icon: Scissors },
      { titleKey: "adminNav.services", href: "/admin/services", icon: Wrench, hideFromModerator: true },
      { titleKey: "adminNav.servicesLive", href: "/admin/services/live", icon: Activity },
      { titleKey: "adminNav.autoparts", href: "/admin/autoparts", icon: Car, hideFromModerator: true },
      { titleKey: "adminNav.wholesale", href: "/admin/wholesale", icon: Boxes, hideFromModerator: true },
      { titleKey: "adminNav.aiControl", href: "/admin/ai", icon: Brain, superAdminOnly: true },
    ],
  },
  {
    labelKey: "adminNav.groupCommerce",
    items: [
      { titleKey: "adminNav.orders", href: "/admin?tab=orders", icon: ClipboardList, hideFromModerator: true },
      { titleKey: "adminNav.deliveries", href: "/admin/deliveries", icon: Truck, hideFromModerator: true },
      { titleKey: "adminNav.deliveryLive", href: "/admin/delivery/live", icon: Truck, hideFromModerator: true },
      { titleKey: "adminNav.drivers", href: "/admin/driver-applications", icon: Truck, hideFromModerator: true },
      { titleKey: "adminNav.agents", href: "/admin/agent-applications", icon: Briefcase, hideFromModerator: true },
      { titleKey: "adminNav.subscriptions", href: "/admin/vip-subscriptions", icon: Crown, hideFromModerator: true },
    ],
  },
  {
    labelKey: "adminNav.groupFinance",
    items: [
      { titleKey: "adminNav.wallet", href: "/admin?tab=wallet", icon: Wallet, hideFromModerator: true },
      { titleKey: "adminNav.finance", href: "/admin/finance", icon: FileSpreadsheet, hideFromModerator: true },
      { titleKey: "adminNav.transactions", href: "/admin/transactions", icon: Banknote, hideFromModerator: true },
      { titleKey: "adminNav.taxConfig", href: "/fulfillment?view=admin", icon: FileSpreadsheet, hideFromModerator: true },
      { titleKey: "adminNav.commissions", href: "/admin/commissions", icon: Banknote, superAdminOnly: true },
      { titleKey: "adminNav.stripe", href: "/admin/stripe-transactions", icon: CreditCard, superAdminOnly: true },
      { titleKey: "adminNav.moncash", href: "/admin/moncash-transactions", icon: Landmark, hideFromModerator: true },
      { titleKey: "adminNav.loans", href: "/admin/loans", icon: Landmark, hideFromModerator: true },
      { titleKey: "adminNav.flexCard", href: "/admin/flex-card", icon: CreditCard, hideFromModerator: true },
      { titleKey: "adminNav.revenue", href: "/admin?tab=revenue", icon: BarChart3, superAdminOnly: true },
    ],
  },
  {
    labelKey: "adminNav.groupMedia",
    items: [
      ...(isFlexaTvEnabled()
        ? [{ titleKey: "adminNav.tv", href: "/admin/tv", icon: Tv, hideFromModerator: true as const }]
        : []),
      { titleKey: "adminNav.music", href: "/admin/music", icon: Music2, hideFromModerator: true },
      { titleKey: "adminNav.broadcast", href: "/admin/broadcast", icon: Radio, hideFromModerator: true },
      { titleKey: "adminNav.push", href: "/admin/push-notifications", icon: Radio, hideFromModerator: true },
    ],
  },
  {
    labelKey: "adminNav.groupSystem",
    items: [
      { titleKey: "adminNav.search", href: "/admin/search", icon: Search },
      { titleKey: "adminNav.systemHealth", href: "/admin/system-health", icon: HeartPulse, hideFromModerator: true },
      { titleKey: "adminNav.emergency", href: "/admin/emergency", icon: Siren, superAdminOnly: true },
      { titleKey: "adminNav.mfa", href: "/admin/mfa", icon: KeyRound },
      { titleKey: "adminNav.fraud", href: "/admin/fraud", icon: Shield, hideFromModerator: true },
      { titleKey: "adminNav.logs", href: "/admin/security", icon: Activity },
      { titleKey: "adminNav.auditExport", href: "/admin/audit", icon: FileSpreadsheet },
      { titleKey: "adminNav.settings", href: "/admin?tab=fees", icon: Settings, superAdminOnly: true },
    ],
  },
];

export function adminNavIsActive(location: string, search: string, href: string): boolean {
  const [path, query = ""] = href.split("?");
  const locPath = (location.split("?")[0] || "/").replace(/\/$/, "") || "/";
  const hrefPath = path.replace(/\/$/, "") || "/";

  if (hrefPath === "/admin" && !query) {
    return locPath === "/admin";
  }
  if (query) {
    const wantTab = new URLSearchParams(query).get("tab");
    const haveTab = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("tab");
    return locPath === hrefPath && wantTab === haveTab;
  }
  return locPath === hrefPath || locPath.startsWith(hrefPath + "/");
}
