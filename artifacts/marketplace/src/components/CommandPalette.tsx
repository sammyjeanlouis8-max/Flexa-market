import { useMusicEnabled } from "@/lib/musicFeature";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { useLocation } from "wouter";
import {
  Home,
  Search,
  Plus,
  MessageCircle,
  Wallet,
  ShoppingBag,
  ShoppingCart,
  Settings,
  Film,
  Music2,
  Tv,
  Heart,
  Tag,
  Crown,
  HelpCircle,
  Sparkles,
  Calculator,
  UtensilsCrossed,
  Warehouse,
  Scissors,
  Car,
  Camera,
  Wrench,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { isFlexaTvEnabled } from "@/lib/flexaTvLaunch";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useAuth } from "@/contexts/auth";
import { prefetchRoute } from "@/lib/prefetchRoutes";
import { canAccessWholesale } from "@/lib/wholesaleAccess";
import { canAccessRestaurant } from "@/lib/restaurantAccess";
import { canAccessBeauty } from "@/lib/beautyAccess";
import { canAccessServices } from "@/lib/servicesAccess";
import { canAccessAutoparts } from "@/lib/autopartsAccess";

type CommandEntry = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  keywords?: string;
  moduleAccess?: "wholesale" | "restaurant" | "beauty" | "services" | "autoparts";
  auth?: boolean;
};

/**
 * Desktop ⌘K / Ctrl+K command palette — native-app style quick navigation.
 * English-first labels with i18n where keys already exist.
 */
export function CommandPalette() {
  const showMusic = useMusicEnabled();
  const [open, setOpen] = useState(false);
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { t } = useTranslation();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const entries = useMemo(() => {
    const base: CommandEntry[] = [
      { href: "/", label: t("nav.home", { defaultValue: "Home" }), icon: Home, keywords: "home feed" },
      { href: "/search", label: t("nav.search", { defaultValue: "Search" }), icon: Search, keywords: "find listings" },
      { href: "/sell", label: t("nav.sell", { defaultValue: "Sell" }), icon: Plus, keywords: "create listing", auth: true },
      { href: "/messages", label: t("nav.messages", { defaultValue: "Messages" }), icon: MessageCircle, auth: true },
      { href: "/cart", label: t("nav.cart", { defaultValue: "Cart" }), icon: ShoppingCart },
      { href: "/orders", label: t("nav.orders", { defaultValue: "Orders" }), icon: ShoppingBag, auth: true },
      { href: "/wallet", label: t("nav.wallet", { defaultValue: "Wallet" }), icon: Wallet, auth: true },
      { href: "/saved", label: t("nav.saved", { defaultValue: "Saved" }), icon: Heart, auth: true },
      { href: "/offers", label: t("nav.offers", { defaultValue: "Offers" }), icon: Tag, auth: true },
      { href: "/subscription", label: t("nav.subscription", { defaultValue: "Subscription" }), icon: Crown, auth: true },
      { href: "/videos", label: t("nav.videos", { defaultValue: "Videos" }), icon: Film },
      { href: "/wholesale", label: t("nav.flexaWholesale", { defaultValue: "Flexa Wholesale" }), icon: Warehouse, keywords: "wholesale bulk b2b", moduleAccess: "wholesale" },
      {
        href: "/restaurant",
        label: t("nav.flexaRestaurant", { defaultValue: "Flexa Restaurant" }),
        icon: UtensilsCrossed,
        keywords: "food restaurant kitchen truck",
        moduleAccess: "restaurant",
      },
      {
        href: "/beauty",
        label: t("nav.seduireBeauty", { defaultValue: "Séduire Beauty" }),
        icon: Scissors,
        keywords: "beauty salon barber spa nails",
        moduleAccess: "beauty",
      },
      {
        href: "/services",
        label: t("nav.flexaServices", { defaultValue: "Flexa Services" }),
        icon: Wrench,
        keywords: "services trades plumbing electrical",
        moduleAccess: "services",
      },
      {
        href: "/autoparts",
        label: t("nav.flexaAutoparts", { defaultValue: "Autoparts" }),
        icon: Car,
        keywords: "auto parts spare oem garage scan",
        moduleAccess: "autoparts",
      },
      {
        href: "/smart-scan",
        label: t("autoparts.smartScan", { defaultValue: "Smart Scan" }),
        icon: Camera,
        keywords: "barcode qr photo scan oem",
        moduleAccess: "autoparts",
      },
      ...(isFlexaTvEnabled() ? [{ href: "/tv", label: "Flexa TV", icon: Tv }] : []),
      ...(showMusic ? [{ href: "/music", label: "Flexa Music", icon: Music2 } as const] : []),
      { href: "/chatbot", label: "FlexaBot AI", icon: Sparkles },
      { href: "/calculator", label: "CalcAI", icon: Calculator, auth: true },
      { href: "/support", label: t("nav.support", { defaultValue: "Support" }), icon: HelpCircle },
      { href: "/settings", label: t("nav.settings", { defaultValue: "Settings" }), icon: Settings, auth: true },
    ];
    return base.filter((e) => {
      if (e.auth && !user) return false;
      if (e.moduleAccess === "wholesale" && !canAccessWholesale(user)) return false;
      if (e.moduleAccess === "restaurant" && !canAccessRestaurant(user)) return false;
      if (e.moduleAccess === "beauty" && !canAccessBeauty(user)) return false;
      if (e.moduleAccess === "services" && !canAccessServices(user)) return false;
      if (e.moduleAccess === "autoparts" && !canAccessAutoparts(user)) return false;
      return true;
    });
  }, [showMusic, t, user]);

  const go = (href: string) => {
    prefetchRoute(href);
    setOpen(false);
    setLocation(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden md:inline-flex items-center gap-2 h-9 px-3 rounded-xl border border-border bg-muted/40 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        aria-label="Open command palette"
        data-testid="command-palette-trigger"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Quick jump</span>
        <kbd className="pointer-events-none ml-1 rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">
          ⌘K
        </kbd>
      </button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Search pages and actions…" />
        <CommandList>
          <CommandEmpty>No matching page.</CommandEmpty>
          <CommandGroup heading="Navigate">
            {entries.map((entry) => {
              const Icon = entry.icon;
              return (
                <CommandItem
                  key={entry.href}
                  value={`${entry.label} ${entry.keywords ?? ""} ${entry.href}`}
                  onSelect={() => go(entry.href)}
                  onMouseEnter={() => prefetchRoute(entry.href)}
                >
                  <Icon className="mr-2 h-4 w-4" />
                  <span>{entry.label}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Tips">
            <CommandItem disabled value="tip-search">
              Tip: press ⌘K / Ctrl+K anytime on desktop
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
