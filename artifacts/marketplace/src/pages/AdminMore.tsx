import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ChevronRight, Users, ClipboardList, Crown, AlertTriangle, Shield, UtensilsCrossed, Scissors, Brain, Car, Wrench, Boxes } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { isAdminUser, isSuperAdminUser } from "@/lib/adminCountryAccess";
import {
  fetchModuleUnderReviewBadges,
  type ModulePublicationKey,
  type ModuleUnderReviewBadges,
} from "@/lib/modulePublicationReviewApi";

type MoreItem = {
  href: string;
  title: string;
  desc: string;
  icon: typeof Users;
  adminOnly?: boolean;
  superAdminOnly?: boolean;
  reviewModule?: ModulePublicationKey;
};

/**
 * Flexa Control → More hub.
 * Users lives here (not on the bottom tab bar) for Admin / Super Admin.
 */
export default function AdminMore() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isSuperAdmin = isSuperAdminUser(user as any);
  const isAdmin = isAdminUser(user as any);
  const [reviewBadges, setReviewBadges] = useState<ModuleUnderReviewBadges | null>(null);

  useEffect(() => {
    if (!isAdmin && !isSuperAdmin) return;
    let cancelled = false;
    void fetchModuleUnderReviewBadges()
      .then((badges) => {
        if (!cancelled) setReviewBadges(badges);
      })
      .catch(() => {
        if (!cancelled) setReviewBadges(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, isSuperAdmin]);

  const items: MoreItem[] = [
    { href: "/admin/access", title: t("adminAccess.title"), desc: t("adminAccess.permissions"), icon: Shield },
    {
      href: "/admin/users",
      title: t("adminNav.users", { defaultValue: "Users" }),
      desc: t("adminUsers.moreDesc", { defaultValue: "Accounts, status, and moderation" }),
      icon: Users,
      adminOnly: true,
    },
    {
      href: "/admin/operations",
      title: t("adminNav.operations", { defaultValue: "Operations" }),
      desc: t("adminUsers.opsDesc", { defaultValue: "Queues and bulk actions" }),
      icon: ClipboardList,
    },
    {
      href: "/admin/flagged",
      title: t("adminNav.flagged", { defaultValue: "Flagged" }),
      desc: t("adminUsers.flaggedDesc", { defaultValue: "Registration risk signals" }),
      icon: AlertTriangle,
      adminOnly: true,
    },
    {
      href: "/admin/team",
      title: t("adminNav.admins", { defaultValue: "Admin team" }),
      desc: t("adminUsers.teamDesc", { defaultValue: "Staff roles and access" }),
      icon: Crown,
      superAdminOnly: true,
    },
    {
      href: "/admin/security",
      title: t("adminNav.security", { defaultValue: "Security" }),
      desc: t("adminUsers.securityDesc", { defaultValue: "Logs and audit trail" }),
      icon: Shield,
    },
    {
      href: "/admin/restaurants",
      title: t("adminNav.restaurants", { defaultValue: "Flexa Restaurant" }),
      desc: t("adminUsers.restaurantsDesc", { defaultValue: "Identity review and restaurant suspension" }),
      icon: UtensilsCrossed,
      adminOnly: true,
      reviewModule: "restaurant",
    },
    {
      href: "/admin/beauty",
      title: t("adminNav.beauty", { defaultValue: "Séduire Beauty" }),
      desc: t("adminUsers.beautyDesc", { defaultValue: "Applications, categories, and country rollout" }),
      icon: Scissors,
      reviewModule: "beauty",
    },
    {
      href: "/admin/ai",
      title: t("adminNav.aiControl", { defaultValue: "AI Control Center" }),
      desc: t("adminUsers.aiControlDesc", { defaultValue: "Gemini status, usage, and search intelligence" }),
      icon: Brain,
      superAdminOnly: true,
    },
    {
      href: "/admin/autoparts",
      title: t("adminNav.autoparts", { defaultValue: "Flexa Autoparts" }),
      desc: t("adminUsers.autopartsDesc", { defaultValue: "Store applications, verification, and inventory oversight" }),
      icon: Car,
      superAdminOnly: true,
      reviewModule: "autoparts",
    },
    {
      href: "/admin/services",
      title: t("adminNav.services", { defaultValue: "Flexa Services" }),
      desc: t("adminUsers.servicesDesc", { defaultValue: "Provider applications, IDV, and category oversight" }),
      icon: Wrench,
      superAdminOnly: true,
      reviewModule: "services",
    },
    {
      href: "/admin/wholesale",
      title: t("adminNav.wholesale", { defaultValue: "Flexa Wholesale" }),
      desc: t("adminUsers.wholesaleDesc", { defaultValue: "Sellers, warehouses, products, and B2B oversight" }),
      icon: Boxes,
      adminOnly: true,
      reviewModule: "wholesale",
    },
  ];

  const visible = items.filter((item) => {
    if (item.superAdminOnly && !isSuperAdmin) return false;
    if (item.adminOnly && !isAdmin) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-lg px-4 pb-8 pt-4" data-testid="admin-more-page">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {t("adminNav.more", { defaultValue: "More" })}
      </p>
      <h1 className="mt-1 text-2xl font-black tracking-tight text-foreground">
        {t("adminNav.more", { defaultValue: "More" })}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("adminUsers.moreSubtitle", { defaultValue: "People, operations, and system tools" })}
      </p>

      <div className="mt-5 overflow-hidden rounded-2xl border border-border bg-card">
        {visible.map((item, idx) => {
          const Icon = item.icon;
          const reviewCount = item.reviewModule ? reviewBadges?.[item.reviewModule] ?? 0 : 0;
          const href = item.reviewModule ? `${item.href}?review=1` : item.href;
          return (
            <Link
              key={item.href}
              href={href}
              className={`flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-[hsl(152,40%,96%)] active:bg-[hsl(152,40%,94%)] ${
                idx > 0 ? "border-t border-border" : ""
              }`}
              data-testid={`admin-more-link-${item.href.replace(/\W+/g, "-")}`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(152,45%,94%)] text-[hsl(152,65%,22%)]">
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold text-foreground">{item.title}</span>
                <span className="block text-[12px] text-muted-foreground">{item.desc}</span>
              </span>
              {reviewCount > 0 ? (
                <span
                  className="inline-flex min-w-[1.25rem] shrink-0 items-center justify-center rounded-full bg-[hsl(28,95%,48%)] px-1.5 py-0.5 text-[10px] font-black tabular-nums text-white"
                  data-testid={`admin-more-review-badge-${item.reviewModule}`}
                >
                  {reviewCount > 99 ? "99+" : reviewCount}
                </span>
              ) : null}
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
