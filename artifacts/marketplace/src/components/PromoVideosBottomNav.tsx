import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { Home, ShoppingBag, MessageCircle, UserRound, Plus } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

/**
 * Single bottom inset for the promo nav.
 * Prefer CSS env(); fall back to --sab (iOS FlexaMarket WKWebView) and
 * --flexa-android-bottom. Always max() — never sum. Cap at 48px.
 */
export const PROMO_NAV_SAFE_BOTTOM =
  "min(48px, max(env(safe-area-inset-bottom, 0px), var(--sab, 0px), var(--flexa-android-bottom, 0px)))";

/** Compact content row (icons + labels). */
export const PROMO_NAV_CONTENT_PX = 52;

export const PROMO_NAV_HEIGHT_CSS = `calc(${PROMO_NAV_CONTENT_PX}px + ${PROMO_NAV_SAFE_BOTTOM})`;

type ActiveTab = "home" | "products" | "add" | "messages" | "profile";

function resolveActive(pathname: string): ActiveTab {
  if (pathname.startsWith("/videos") || pathname.startsWith("/booster")) return "home";
  if (pathname.startsWith("/search") || pathname.startsWith("/categories") || pathname.startsWith("/listings")) {
    return "products";
  }
  if (pathname.startsWith("/messages") || pathname.startsWith("/inbox") || pathname.startsWith("/chat")) {
    return "messages";
  }
  if (pathname.startsWith("/profile") || pathname.startsWith("/settings") || pathname.startsWith("/account")) {
    return "profile";
  }
  if (pathname === "/" || pathname.startsWith("/?")) return "home";
  return "home";
}

/**
 * Promotional Videos bottom nav — approved reference layout:
 * Home · Products · Add Video · Messages · Profile
 * White bar, Flexa green active accents (no third-party social branding).
 */
export default function PromoVideosBottomNav({
  active,
  onAdd,
  className,
  immersive: _immersive,
}: {
  active?: ActiveTab | "discover" | "favorites";
  onAdd?: () => void;
  className?: string;
  /** Kept for call-site compatibility; reference uses a solid white bar. */
  immersive?: boolean;
}) {
  const { t } = useTranslation();
  const [location, navigate] = useLocation();
  const { user, token } = useAuth();
  const mapped =
    active === "discover" || active === "favorites" || active == null
      ? resolveActive(location)
      : (active as ActiveTab);
  const current = mapped;
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!token) {
      setUnread(0);
      return;
    }
    let cancelled = false;
    void fetch("/api/conversations/unread-count", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) return 0;
        const data = await res.json();
        return Number(data.count ?? 0);
      })
      .then((n) => {
        if (!cancelled) setUnread(n);
      })
      .catch(() => {
        if (!cancelled) setUnread(0);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const goLogin = (next: string) => {
    navigate(`/auth/login?next=${encodeURIComponent(next)}`);
  };

  const handleAdd = () => {
    if (onAdd) {
      onAdd();
      return;
    }
    if (!user) {
      goLogin("/booster/create");
      return;
    }
    navigate("/booster/create");
  };

  const handleMessages = () => {
    if (!user) {
      goLogin("/messages");
      return;
    }
    navigate("/messages");
  };

  const handleProfile = () => {
    if (!user) {
      goLogin("/settings");
      return;
    }
    navigate(`/profile/${user.id}`);
  };

  const itemClass = (isActive: boolean) =>
    cn(
      "flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 transition-colors",
      isActive ? "text-[var(--flexa-green,#146C43)]" : "text-slate-900",
    );

  return (
    <nav
      className={cn(
        "promo-videos-bottom-nav pointer-events-auto fixed inset-x-0 bottom-0 z-[70] border-t border-slate-200 bg-white lg:hidden",
        className,
      )}
      style={{
        paddingBottom: PROMO_NAV_SAFE_BOTTOM,
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      }}
      aria-label={t("nav.main", { defaultValue: "Main navigation" })}
      data-testid="promo-videos-bottom-nav"
    >
      <div
        className="grid w-full grid-cols-5 items-center px-1"
        style={{
          height: `${PROMO_NAV_CONTENT_PX}px`,
          minHeight: `${PROMO_NAV_CONTENT_PX}px`,
          maxHeight: `${PROMO_NAV_CONTENT_PX}px`,
          background: "transparent",
        }}
      >
        <button
          type="button"
          onClick={() => navigate("/")}
          className={itemClass(current === "home")}
          data-testid="nav-promo-home"
        >
          <Home className={cn("h-[22px] w-[22px]", current === "home" && "fill-[var(--flexa-green,#146C43)]/15")} strokeWidth={current === "home" ? 2.4 : 1.9} />
          <span className={cn("text-[10px] leading-none", current === "home" ? "font-black" : "font-semibold")}>
            {t("nav.home")}
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigate("/search")}
          className={itemClass(current === "products")}
          data-testid="nav-promo-products"
          aria-current={current === "products" ? "page" : undefined}
        >
          <ShoppingBag className="h-[22px] w-[22px]" strokeWidth={current === "products" ? 2.4 : 1.9} />
          <span className={cn("text-[10px] leading-none", current === "products" ? "font-black" : "font-semibold")}>
            {t("nav.products", { defaultValue: t("nav.discover", { defaultValue: "Products" }) })}
          </span>
        </button>

        <div className="relative flex h-full items-center justify-center">
          <button
            type="button"
            onClick={handleAdd}
            className="relative -mt-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--flexa-green,#146C43)] text-white shadow-[0_2px_10px_rgba(20,108,67,0.35)] active:scale-95 transition-transform"
            aria-label={t("videoFeed.addBoost", { defaultValue: "Add promotional video" })}
            data-testid="nav-promo-add"
          >
            <Plus className="h-6 w-6" strokeWidth={2.75} />
          </button>
        </div>

        <button
          type="button"
          onClick={handleMessages}
          className={itemClass(current === "messages")}
          data-testid="nav-promo-messages"
          aria-current={current === "messages" ? "page" : undefined}
        >
          <span className="relative">
            <MessageCircle className="h-[22px] w-[22px]" strokeWidth={current === "messages" ? 2.4 : 1.9} />
            {unread > 0 ? (
              <span className="absolute -right-2 -top-1 min-w-[16px] rounded-full bg-red-500 px-1 text-center text-[9px] font-black leading-4 text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </span>
          <span className={cn("text-[10px] leading-none", current === "messages" ? "font-black" : "font-semibold")}>
            {t("nav.messages", { defaultValue: "Messages" })}
          </span>
        </button>

        <button
          type="button"
          onClick={handleProfile}
          className={itemClass(current === "profile")}
          data-testid="nav-promo-profile"
        >
          <UserRound className="h-[22px] w-[22px]" strokeWidth={current === "profile" ? 2.4 : 1.9} />
          <span className={cn("text-[10px] leading-none", current === "profile" ? "font-black" : "font-semibold")}>
            {t("nav.profile")}
          </span>
        </button>
      </div>
    </nav>
  );
}
