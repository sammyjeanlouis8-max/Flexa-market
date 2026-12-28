import { Shield, MessageSquare } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  BarChart3,
  Bell,
  ChevronLeft,
  CreditCard,
  Grid2X2,
  Home,
  LayoutDashboard,
  LogOut,
  Moon,
  Package,
  Search,
  Sun,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useTheme } from "@/components/theme-provider";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { ADMIN_NAV_GROUPS, adminNavIsActive } from "./adminNav";

function useAdminRoleFlags() {
  const { user } = useAuth();
  const explicit = String(user?.role ?? "").toLowerCase().replace(/[\s_-]/g, "");
  const role = ["moderator", "support"].includes(explicit) ? explicit :
    user?.isSuperAdmin || explicit === "superadmin" ? "superadmin" :
    user?.isAdmin || explicit === "admin" ? "admin" : "user";
  return {
    isSuperAdmin: role === "superadmin",
    isModerator: role === "moderator",
    isSupport: role === "support",
    isAdmin: role === "admin" || role === "superadmin",
    displayName: user?.name || user?.email || "Admin",
    roleLabel: role === "superadmin"
      ? "Super Admin"
      : role === "moderator"
        ? "Moderator"
        : role === "support" ? "Support" : "Admin",
  };
}

function AdminSidebarNav() {
  const { t } = useTranslation();
  const [location] = useLocation();
  const search = useSearch();
  const { isSuperAdmin, isModerator, isSupport } = useAdminRoleFlags();

  const groups = useMemo(() => {
    return ADMIN_NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => {
        if (isSupport && !["/admin/live-support", "/admin/support", "/admin/access"].includes(item.href)) return false;
        if (item.superAdminOnly && !isSuperAdmin) return false;
        if (item.hideFromModerator && isModerator) return false;
        return true;
      }),
    })).filter((g) => g.items.length > 0);
  }, [isSuperAdmin, isModerator, isSupport]);

  return (
    <>
      {groups.map((group) => (
        <SidebarGroup key={group.labelKey}>
          <SidebarGroupLabel>{t(group.labelKey)}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {group.items.map((item) => {
                const active = adminNavIsActive(location, search, item.href);
                const Icon = item.icon;
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={active} tooltip={t(item.titleKey)}>
                      <Link href={item.href}>
                        <Icon />
                        <span>{t(item.titleKey)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  );
}

function AdminTopBar() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { token } = useAuth();
  const { displayName, roleLabel, isSupport, isModerator } = useAdminRoleFlags();
  const [location, setLocation] = useLocation();
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifItems, setNotifItems] = useState<Array<{ id: number; title: string; body?: string; href?: string; createdAt?: string }>>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const resolvedDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    if (!notifOpen || !token || isSupport) return;
    setNotifItems([]);
    let cancelled = false;
    setNotifLoading(true);
    void apiFetch<{ items: typeof notifItems }>("/api/admin/notifications/feed?limit=15")
      .then((res) => {
        if (!cancelled) setNotifItems(res.items || []);
      })
      .catch(() => {
        if (!cancelled) setNotifItems([]);
      })
      .finally(() => {
        if (!cancelled) setNotifLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [notifOpen, token, isSupport]);

  const handleBack = useCallback(() => {
    // Mobile Safari often reports history.length > 1 even on a deep-link
    // entry, so history.back() can no-op or leave the SPA. Prefer explicit
    // in-app parents for Flexa Control routes.
    const path = (location || "/").split("?")[0].replace(/\/$/, "") || "/";
    if (path === "/admin" || path === "/") {
      setLocation("/");
      return;
    }
    if (path.startsWith("/admin/")) {
      setLocation("/admin");
      return;
    }
    try {
      const ref = typeof document !== "undefined" ? document.referrer : "";
      if (ref) {
        const origin = window.location.origin;
        if (new URL(ref).origin === origin) {
          window.history.back();
          return;
        }
      }
    } catch {
      /* ignore */
    }
    setLocation("/admin");
  }, [location, setLocation]);

  // Compact Flexa Control bar: one safe-area pad (env / --sat fallback) + 56px row.
  const iconBtn =
    "h-9 w-9 shrink-0 rounded-full text-white hover:bg-white/15 hover:text-white";

  return (
    <header
      className="admin-console-header sticky top-0 z-30 flex shrink-0 flex-col border-b border-black/20 bg-[hsl(152,65%,18%)] text-white"
      style={{
        // Single inset only — do not also bake safe-area into minHeight (that
        // visually doubled the green gap under the Dynamic Island).
        paddingTop: "max(env(safe-area-inset-top, 0px), var(--sat, 0px))",
      }}
      data-testid="admin-top-bar"
    >
      <div className="flex h-14 w-full items-center gap-1 px-2 sm:px-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={iconBtn}
          onClick={handleBack}
          aria-label={t("adminNav.back", { defaultValue: "Back" })}
          data-testid="admin-button-back"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2.25} />
        </Button>
        <SidebarTrigger
          className={cn(iconBtn, "[&_svg]:text-white")}
          aria-label={t("adminNav.menu", { defaultValue: "Admin menu" })}
          data-testid="admin-sidebar-trigger"
        />
        <div className="min-w-0 flex-1 px-1 text-center sm:text-left">
          <p className="truncate text-sm font-bold tracking-tight text-white">
            {t("adminControl.shellBrand", { defaultValue: "Flexa Control" })}
          </p>
          <p className="truncate text-[11px] text-white/70">
            {t("adminControl.commandCenter", { defaultValue: "Command Center" })} · {roleLabel}
          </p>
        </div>
        <Button
          asChild
          variant="ghost"
          size="icon"
          className={cn(iconBtn, "text-[var(--flexa-orange)] hover:text-[var(--flexa-orange)]")}
          aria-label={isSupport ? t("adminNav.support") : t("adminNav.dashboard", { defaultValue: "Dashboard" })}
          data-testid="admin-button-home"
        >
          <Link href={isSupport ? "/admin/live-support" : "/admin"}>
            <LayoutDashboard className="h-5 w-5" />
          </Link>
        </Button>
        {!isSupport && <Button
          asChild
          variant="ghost"
          size="icon"
          className={iconBtn}
          aria-label={t("adminNav.search", { defaultValue: "Search" })}
          data-testid="admin-button-search"
        >
          <Link href="/admin/search">
            <Search className="h-4 w-4" />
          </Link>
        </Button>}
        {!isSupport && <div className="relative">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={iconBtn}
            aria-label={t("adminNav.notifications")}
            title={t("adminNav.notifications")}
            onClick={() => setNotifOpen((v) => !v)}
            data-testid="admin-button-notifications"
          >
            <Bell className="h-4 w-4" />
          </Button>
          {notifOpen ? (
            <div className="absolute right-0 top-11 z-50 w-[min(92vw,22rem)] overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-xl">
              <div className="border-b px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Staff activity
              </div>
              <div className="max-h-80 overflow-y-auto">
                {notifLoading ? (
                  <p className="px-3 py-4 text-sm text-muted-foreground">Loading…</p>
                ) : notifItems.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-muted-foreground">No recent admin actions.</p>
                ) : (
                  notifItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="block w-full border-b px-3 py-2.5 text-left last:border-0 hover:bg-muted/60"
                      onClick={() => {
                        setNotifOpen(false);
                        if (item.href) setLocation(item.href);
                      }}
                    >
                      <p className="truncate text-sm font-semibold">{item.title}</p>
                      {item.body ? <p className="truncate text-xs text-muted-foreground">{item.body}</p> : null}
                    </button>
                  ))
                )}
              </div>
              <Link
                href={isModerator ? "/admin/audit" : "/admin/security"}
                className="block border-t px-3 py-2 text-center text-xs font-semibold text-[var(--flexa-green)]"
                onClick={() => setNotifOpen(false)}
              >
                Open security log
              </Link>
            </div>
          ) : null}
        </div>}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={iconBtn}
          aria-label={resolvedDark ? "Light mode" : "Dark mode"}
          onClick={() => setTheme(resolvedDark ? "light" : "dark")}
        >
          {resolvedDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
        <Button
          asChild
          size="sm"
          className="hidden h-8 gap-1 border-0 bg-[var(--flexa-orange)] text-white hover:bg-[var(--flexa-orange-deep)] lg:inline-flex"
        >
          <Link href="/">
            <Home className="h-3.5 w-3.5" />
            {t("adminNav.backToSite")}
          </Link>
        </Button>
      </div>
    </header>
  );
}

/**
 * Enterprise admin application shell (Seller Central–style).
 * Wraps all /admin* pages; marketplace chrome should be hidden by Layout.
 */
function EmergencyOpsBanner() {
  const { isAdmin } = useAdminRoleFlags();
  const { token } = useAuth();
  const [flags, setFlags] = useState<{
    freezeBoosts?: boolean;
    freezePayouts?: boolean;
    freezeNewListings?: boolean;
    freezeLogins?: boolean;
    maintenanceMessage?: string;
  } | null>(null);

  useEffect(() => {
    if (!token || !isAdmin) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await apiFetch<{
          freezeBoosts?: boolean;
          freezePayouts?: boolean;
          freezeNewListings?: boolean;
          freezeLogins?: boolean;
          maintenanceMessage?: string;
        }>("/api/admin/emergency/status");
        if (!cancelled) setFlags(res);
      } catch {
        if (!cancelled) setFlags(null);
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [token, isAdmin]);

  if (!isAdmin || !flags) return null;
  const active = [
    flags.freezeBoosts && "Boosts",
    flags.freezePayouts && "Payouts",
    flags.freezeNewListings && "Listings",
    flags.freezeLogins && "Logins",
  ].filter(Boolean) as string[];
  if (!active.length) return null;

  return (
    <div
      className="border-b border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
      data-testid="admin-emergency-banner"
      role="status"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-sm">
        <p className="font-semibold">
          Emergency freezes active: {active.join(" · ")}
          {flags.maintenanceMessage ? ` — ${flags.maintenanceMessage}` : ""}
        </p>
        <Link href="/admin/emergency" className="text-xs font-bold underline underline-offset-2">
          Open Emergency Center
        </Link>
      </div>
    </div>
  );
}

export default function AdminShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const { isSuperAdmin } = useAdminRoleFlags();

  return (
    <SidebarProvider defaultOpen>
      <Sidebar collapsible="icon" variant="sidebar" className="border-r border-sidebar-border">
        <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
          <Link href="/admin" className="flex items-center gap-2.5 rounded-md px-1 py-1 hover:bg-sidebar-accent">
            <div className="flex h-8 w-8 items-center justify-center rounded-md text-white shadow-sm" style={{ backgroundColor: "hsl(152, 65%, 18%)" }}>
              <ShieldMark />
            </div>
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <p className="truncate text-sm font-bold leading-tight tracking-tight">
                {t("adminControl.shellBrand")}
              </p>
              <p className="truncate text-[10px] text-muted-foreground">
                {isSuperAdmin ? t("adminNav.roleSuper") : t("adminNav.roleStaff")}
              </p>
            </div>
          </Link>
        </SidebarHeader>
        <SidebarContent>
          <AdminSidebarNav />
        </SidebarContent>
        <SidebarFooter className="border-t border-sidebar-border gap-1 p-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip={t("adminNav.backToSite")}>
                <Link href="/">
                  <ChevronLeft />
                  <span>{t("adminNav.backToSite")}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip={t("adminNav.signOut")}
                onClick={() => logout?.()}
              >
                <LogOut />
                <span>{t("adminNav.signOut")}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="min-w-0 bg-muted/30">
        <AdminTopBar />
        <EmergencyOpsBanner />
        <div className={cn("flex-1 min-w-0 overflow-x-hidden pb-[calc(4.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0")}>
          {children}
        </div>
        <AdminMobileBottomNav />
      </SidebarInset>
    </SidebarProvider>
  );
}

function AdminMobileBottomNav() {
  const { isSuperAdmin, isAdmin, isSupport } = useAdminRoleFlags();
  const { t } = useTranslation();
  const [location] = useLocation();
  const search = useSearch();
  const path = (location || "/").split("?")[0];

  // Users is under More (not a primary tab) for Admin / Super Admin.
  const items = [
    {
      id: "dashboard",
      href: "/admin",
      label: t("adminNav.dashboard", { defaultValue: "Dashboard" }),
      icon: LayoutDashboard,
      active: path === "/admin" && !search.includes("tab="),
    },
    {
      id: "orders",
      href: "/admin?tab=orders",
      label: t("adminNav.orders", { defaultValue: "Orders" }),
      icon: Package,
      active: search.includes("tab=orders") || path.includes("/admin/orders"),
    },
    {
      id: "payments",
      href: "/admin/stripe-transactions",
      label: t("adminNav.payments", { defaultValue: "Payments" }),
      icon: CreditCard,
      active: path.includes("stripe") || path.includes("transactions") || search.includes("tab=payments"),
    },
    {
      id: "analytics",
      href: "/admin?tab=views",
      label: t("adminNav.analytics", { defaultValue: "Analytics" }),
      icon: BarChart3,
      active: search.includes("tab=views") || search.includes("tab=revenue"),
    },
    ...(isAdmin && !isSuperAdmin ? [
      { id: "payments", href: "/admin?tab=payments", label: t("adminNav.payments", {defaultValue:"Payments"}), icon: CreditCard, active: search.includes("tab=payments") },
    ] : []),
    ...(!isSuperAdmin && !isAdmin ? [
      { id: "reports", href: "/admin/reports", label: t("adminNav.reports", {defaultValue:"Reports"}), icon: Shield, active: path === "/admin/reports" },
      { id: "support", href: isSupport ? "/admin/live-support" : "/admin/support", label: t("adminNav.support", {defaultValue:"Support"}), icon: MessageSquare, active: path === "/admin/support" || path === "/admin/live-support" },
    ] : []),
    ...(isSupport ? [{ id: "access", href: "/admin/access", label: t("adminAccess.title"), icon: Shield, active: path === "/admin/access" }] : []),
    {
      id: "more",
      href: "/admin/more",
      label: t("adminNav.more", { defaultValue: "More" }),
      icon: Grid2X2,
      active:
        path === "/admin/more"
        || path === "/admin/operations"
        || path === "/admin/team"
        || path === "/admin/users"
        || path.startsWith("/admin/users/")
        || path === "/admin/flagged"
        || path === "/admin/security",
    },
  ] as const;

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/90 lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      data-testid="admin-mobile-bottom-nav"
      aria-label="Admin primary"
    >
      <div className="mx-auto flex h-[3.75rem] max-w-lg items-stretch justify-between px-1">
        {items.filter(item => isSupport ? ["support", "access"].includes(item.id) : isSuperAdmin || (isAdmin && item.id === "orders") || item.href === "/admin?tab=payments" || ["dashboard", "more", "reports", "support"].includes(item.id)).map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              href={item.href}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-semibold transition-colors",
                item.active
                  ? "text-[hsl(152,65%,22%)]"
                  : "text-muted-foreground hover:text-foreground",
              )}
              data-testid={`admin-bottom-nav-${item.id}`}
              aria-current={item.active ? "page" : undefined}
            >
              <Icon className={cn("h-[20px] w-[20px]", item.active && "stroke-[2.4]")} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function ShieldMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M12 2l8 3v6c0 5.25-3.4 9.74-8 11-4.6-1.26-8-5.75-8-11V5l8-3z" />
    </svg>
  );
}
