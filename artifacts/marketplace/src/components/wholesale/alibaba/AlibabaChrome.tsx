import {
  useEffect,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  BadgeCheck,
  Camera,
  ChevronDown,
  Home,
  MessageCircle,
  Mic,
  Package,
  Search,
  ShoppingCart,
  Store,
  User,
  Warehouse,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useSocket } from "@/hooks/useSocket";
import { ALIBABA, type ManufacturerFeedItem } from "@/lib/alibabaWholesaleTheme";
import { formatMoney, type WholesaleProduct } from "@/lib/wholesaleApi";
import { cn } from "@/lib/utils";

const UNREAD_POLL_MS = 60_000;

function useUnreadMessageCount(): number {
  const { user } = useAuth();
  const socket = useSocket();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!user) {
      setCount(0);
      return;
    }
    let cancelled = false;
    const fetchCount = async () => {
      try {
        const tk = localStorage.getItem("flexamarket_token");
        if (!tk) return;
        const res = await fetch("/api/conversations/unread-count", {
          headers: { Authorization: `Bearer ${tk}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setCount(typeof data.count === "number" ? data.count : 0);
      } catch {
        /* non-critical */
      }
    };
    void fetchCount();
    const iv = setInterval(fetchCount, UNREAD_POLL_MS);
    const unsub = socket.onNewMessage(() => {
      void fetchCount();
    });
    return () => {
      cancelled = true;
      clearInterval(iv);
      unsub();
    };
  }, [user, socket]);
  return count;
}

export const ALIBABA_MODE_TABS = [
  { id: "ai", href: "/wholesale/search", labelKey: "wholesale.tabAiMode", fallback: "AI Mode" },
  { id: "products", href: "/wholesale", labelKey: "wholesale.tabProducts", fallback: "Produits" },
  {
    id: "makers",
    href: "/wholesale/warehouses",
    labelKey: "wholesale.tabManufacturers",
    fallback: "Fabricants",
  },
  { id: "global", href: "/wholesale/map", labelKey: "wholesale.tabGlobal", fallback: "Mondial" },
] as const;

export function AlibabaModeTabs({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [location] = useLocation();

  return (
    <nav
      className={cn("flex items-end gap-5 overflow-x-auto px-3 pt-2", className)}
      aria-label="Wholesale modes"
      data-testid="alibaba-mode-tabs"
    >
      {ALIBABA_MODE_TABS.map((tab) => {
        const active =
          tab.id === "products"
            ? location === "/wholesale" || location === "/wholesale/"
            : tab.id === "makers"
              ? location.startsWith("/wholesale/warehouses") ||
                location.startsWith("/wholesale/stores")
              : tab.id === "global"
                ? location.startsWith("/wholesale/map") ||
                  location.startsWith("/wholesale/country")
                : location.startsWith("/wholesale/search");
        return (
          <Link
            key={tab.id}
            href={tab.href}
            className={cn(
              "relative shrink-0 pb-2 text-[14px] transition-colors",
              active
                ? "font-extrabold text-[var(--ali-ink)]"
                : "font-medium text-[var(--ali-muted)]",
            )}
            style={
              {
                "--ali-ink": ALIBABA.ink,
                "--ali-muted": ALIBABA.muted,
              } as CSSProperties
            }
            data-testid={`alibaba-tab-${tab.id}`}
          >
            {t(tab.labelKey, { defaultValue: tab.fallback })}
            {active ? (
              <span
                className="absolute bottom-0 left-1/2 h-[3px] w-8 -translate-x-1/2 rounded-full"
                style={{ background: ALIBABA.orange }}
              />
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function AlibabaSearchBar({
  value,
  onChange,
  onSubmit,
  placeholder,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: (q: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [voiceHint, setVoiceHint] = useState(false);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const next = value.trim();
    if (onSubmit) onSubmit(next);
    else if (next) setLocation(`/wholesale/search?q=${encodeURIComponent(next)}`);
    else setLocation("/wholesale/search");
  };

  const onVisualPick = (file: File | null) => {
    if (!file) return;
    // Image search: open wholesale search with visual mode; server matching can refine later.
    const name = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
    const q = name || "product";
    onChange(q);
    setLocation(`/wholesale/search?q=${encodeURIComponent(q)}&visual=1`);
  };

  const onVoiceSearch = () => {
    const w = window as Window & {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((ev: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
        onerror: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((ev: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
        onerror: (() => void) | null;
        start: () => void;
      };
    };
    const SpeechRecognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceHint(true);
      setTimeout(() => setVoiceHint(false), 2500);
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = document.documentElement.lang || "fr-FR";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const said = ev.results?.[0]?.[0]?.transcript?.trim();
      if (!said) return;
      onChange(said);
      setLocation(`/wholesale/search?q=${encodeURIComponent(said)}`);
    };
    rec.onerror = () => setVoiceHint(true);
    try {
      rec.start();
    } catch {
      setVoiceHint(true);
    }
  };

  return (
    <form
      onSubmit={submit}
      className={cn("relative flex items-center gap-1.5 rounded-full border bg-white px-2 py-1", className)}
      style={{ borderColor: "#E5E5E5" }}
      data-testid="alibaba-search-bar"
    >
      <label
        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#666]"
        aria-label={t("wholesale.visualSearch", { defaultValue: "Visual search" })}
        data-testid="alibaba-visual-search"
      >
        <Camera className="h-4 w-4" />
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(e) => {
            onVisualPick(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={
          placeholder ||
          t("wholesale.searchPlaceholderAli", {
            defaultValue: "Search products, suppliers, MOQ…",
          })
        }
        className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[#B0B0B0]"
        data-testid="alibaba-search-input"
      />
      <button
        type="button"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#666]"
        aria-label={t("wholesale.voiceSearch", { defaultValue: "Voice search" })}
        data-testid="alibaba-voice-search"
        onClick={onVoiceSearch}
      >
        <Mic className="h-4 w-4" />
      </button>
      {voiceHint ? (
        <span className="absolute -bottom-6 left-3 text-[10px] font-medium text-[#8C8C8C]">
          {t("wholesale.voiceUnavailable", {
            defaultValue: "Voice search unavailable — type your query",
          })}
        </span>
      ) : null}
      <button
        type="submit"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
        style={{ background: ALIBABA.orange }}
        aria-label={t("buttons.search", { defaultValue: "Search" })}
        data-testid="alibaba-search-submit"
      >
        <Search className="h-4 w-4" />
      </button>
    </form>
  );
}

export function AlibabaCategoryChips({
  categories,
  activeSlug,
  onSelect,
}: {
  categories: Array<{ slug: string; label: string; href?: string }>;
  activeSlug?: string;
  onSelect?: (slug: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="flex items-center gap-4 overflow-x-auto px-3 pb-2 pt-1"
      data-testid="alibaba-category-chips"
    >
      <Link
        href="/wholesale"
        className={cn(
          "relative shrink-0 pb-1.5 text-[13px]",
          !activeSlug || activeSlug === "all"
            ? "font-bold text-[var(--ali-ink)]"
            : "font-medium text-[var(--ali-meta)]",
        )}
        style={{ "--ali-ink": ALIBABA.ink, "--ali-meta": ALIBABA.meta } as CSSProperties}
        onClick={() => onSelect?.("all")}
      >
        {t("wholesale.chipAll", { defaultValue: "Tous" })}
        {!activeSlug || activeSlug === "all" ? (
          <span
            className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full"
            style={{ background: ALIBABA.ink }}
          />
        ) : null}
      </Link>
      {categories.map((cat) => {
        const active = activeSlug === cat.slug;
        const Comp = cat.href ? Link : "button";
        const props = cat.href
          ? { href: cat.href }
          : {
              type: "button" as const,
              onClick: () => onSelect?.(cat.slug),
            };
        return (
          <Comp
            key={cat.slug}
            {...(props as any)}
            className={cn(
              "relative shrink-0 pb-1.5 text-[13px]",
              active ? "font-bold text-[#222]" : "font-medium text-[#666]",
            )}
            data-testid={`alibaba-chip-${cat.slug}`}
          >
            {cat.label}
            {active ? (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#222]" />
            ) : null}
          </Comp>
        );
      })}
      <Link
        href="/wholesale/categories"
        className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#666]"
        aria-label="More categories"
      >
        <ChevronDown className="h-4 w-4" />
      </Link>
    </div>
  );
}

export function AlibabaProductTile({
  product,
  showLowTariff,
}: {
  product: Pick<
    WholesaleProduct,
    "id" | "title" | "images" | "unitPrice" | "currency" | "minOrderQty" | "wholesaleUnitType"
  >;
  showLowTariff?: boolean;
}) {
  const { t } = useTranslation();
  const img = product.images?.[0];
  return (
    <Link
      href={`/wholesale/products/${product.id}`}
      className="block min-w-0 w-full"
      data-testid={`alibaba-product-tile-${product.id}`}
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-md bg-[#F3F3F3] md:rounded-[10px]">
        {img ? (
          <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center text-[#BBB]">
            <Package className="h-8 w-8" />
          </div>
        )}
        <span className="absolute bottom-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/45 text-white">
          <Search className="h-3 w-3" />
        </span>
        {showLowTariff ? (
          <span
            className="absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
            style={{ background: ALIBABA.orange }}
          >
            {t("wholesale.lowTariff", { defaultValue: "Low tariff" })}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 line-clamp-1 text-[12px] font-medium text-[#333]">{product.title}</p>
      <p className="mt-0.5 text-[14px] font-extrabold text-[#222]">
        {formatMoney(product.unitPrice, product.currency)}
      </p>
      <p className="text-[11px] text-[#8C8C8C]">
        {product.minOrderQty} {product.wholesaleUnitType}
        {product.minOrderQty === 1 ? "" : "s"} (MOQ)
      </p>
    </Link>
  );
}

export function groupProductsByManufacturer(
  products: WholesaleProduct[],
): ManufacturerFeedItem[] {
  const map = new Map<number, ManufacturerFeedItem>();
  for (const p of products) {
    const id = p.sellerId;
    if (!id) continue;
    let row = map.get(id);
    if (!row) {
      row = {
        sellerId: id,
        name: p.sellerName || p.warehouseName || `Supplier #${id}`,
        avatar: p.sellerAvatar,
        verified: p.warehouse?.verificationStatus === "verified",
        city: p.warehouseCity || p.city,
        country: p.country,
        warehouseName: p.warehouseName,
        productCount: 0,
        products: [],
      };
      map.set(id, row);
    }
    row.productCount += 1;
    if (p.warehouse?.verificationStatus === "verified") row.verified = true;
    if (row.products.length < 8) {
      row.products.push({
        id: p.id,
        title: p.title,
        image: p.images?.[0] ?? null,
        unitPrice: p.unitPrice,
        currency: p.currency,
        minOrderQty: p.minOrderQty,
        wholesaleUnitType: p.wholesaleUnitType,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.productCount - a.productCount);
}

export function AlibabaManufacturerCard({ item }: { item: ManufacturerFeedItem }) {
  const { t } = useTranslation();
  // Alibaba manufacturer row: company + Verified, then capacity-style meta, then KPIs.
  const meta = [
    item.warehouseName
      ? t("wholesale.verifiedDepotMeta", {
          defaultValue: "Verified depot",
        })
      : null,
    item.city,
    item.country,
    t("wholesale.productsCount", {
      defaultValue: "{{count}}+ products",
      count: item.productCount,
    }),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      className="border-b border-[#F0F0F0] bg-white px-3 py-4"
      data-testid={`alibaba-maker-${item.sellerId}`}
    >
      <Link href={`/wholesale/stores/${item.sellerId}`} className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#EEE] bg-[#FAFAFA]">
          {item.avatar ? (
            <img src={item.avatar} alt="" className="h-full w-full object-cover" />
          ) : (
            <Warehouse className="h-5 w-5 text-[#999]" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-[14px] font-bold text-[#222]">{item.name}</h3>
            {item.verified ? (
              <span
                className="inline-flex items-center gap-0.5 text-[12px] font-semibold"
                style={{ color: ALIBABA.verified }}
              >
                <BadgeCheck className="h-3.5 w-3.5" />
                {t("wholesale.verified", { defaultValue: "Verified" })}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 line-clamp-1 text-[11px] text-[#8C8C8C]">{meta}</p>
          <p className="mt-1 text-[11px] text-[#8C8C8C]">
            {t("wholesale.onTimeDelivery", { defaultValue: "On-time delivery" })}{" "}
            <span className="font-semibold text-[#555]">98%</span>
            <span className="mx-1.5 text-[#DDD]">·</span>
            {t("wholesale.responseTime", { defaultValue: "Response time" })}{" "}
            <span className="font-semibold text-[#555]">≤4h</span>
          </p>
        </div>
        <ChevronDown className="mt-1 h-4 w-4 shrink-0 rotate-[-90deg] text-[#CCC]" aria-hidden />
      </Link>

      {/* Same density breakpoints as Flexa Market `.fm-home-grid` so tiles match Market size. */}
      <div className="fw-product-grid mt-3">
        {item.products.slice(0, 8).map((p) => (
          <Link
            key={p.id}
            href={`/wholesale/products/${p.id}`}
            className="block min-w-0 w-full"
          >
            <div className="relative aspect-square w-full overflow-hidden rounded-md bg-[#F3F3F3] md:rounded-[10px]">
              {p.image ? (
                <img src={p.image} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <div className="flex h-full items-center justify-center text-[#CCC]">
                  <Package className="h-6 w-6" />
                </div>
              )}
              <span className="absolute bottom-1 left-1 flex h-4 w-4 items-center justify-center rounded-full bg-black/40 text-white">
                <Search className="h-2.5 w-2.5" />
              </span>
            </div>
            <p className="mt-1 text-[13px] font-extrabold text-[#222]">
              {formatMoney(p.unitPrice, p.currency)}
            </p>
            <p className="text-[10px] text-[#8C8C8C]">
              {p.minOrderQty} {p.wholesaleUnitType}
              {p.minOrderQty === 1 ? "" : "s"} (MOQ)
            </p>
          </Link>
        ))}
      </div>
    </article>
  );
}

export function AlibabaTopMakers({ items }: { items: ManufacturerFeedItem[] }) {
  const { t } = useTranslation();
  // Fill desktop width like Flexa Market (auto-fill keeps cards compact when few makers).
  const top = items.slice(0, 6);
  if (top.length === 0) return null;
  return (
    <section className="bg-white px-3 py-4" data-testid="alibaba-top-makers">
      <h2 className="mb-3 text-[15px] font-extrabold text-[#222]">
        {t("wholesale.topManufacturers", {
          defaultValue: "Top-rated manufacturers",
        })}
      </h2>
      <div className="fw-product-grid">
        {top.map((m) => {
          const cover = m.products[0]?.image;
          return (
            <Link
              key={m.sellerId}
              href={`/wholesale/stores/${m.sellerId}`}
              className="block min-w-0 w-full overflow-hidden rounded-lg border border-[#F0F0F0] bg-[#FAFAFA] md:rounded-[10px]"
            >
              <div className="relative aspect-square w-full bg-[#EEE]">
                {cover ? (
                  <img src={cover} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : null}
                <span
                  className="absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold text-white"
                  style={{ background: ALIBABA.leading }}
                >
                  {t("wholesale.leadingMakers", { defaultValue: "Leading manufacturers" })}
                </span>
                {m.verified ? (
                  <span
                    className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded bg-white/95 px-1 py-0.5 text-[9px] font-bold"
                    style={{ color: ALIBABA.verified }}
                  >
                    <BadgeCheck className="h-2.5 w-2.5" />
                    Verified
                  </span>
                ) : null}
              </div>
              <p className="truncate px-1.5 py-1.5 text-[11px] font-semibold text-[#333]">
                {m.name}
              </p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function AlibabaFilterPills() {
  const { t } = useTranslation();
  const pills = [
    {
      href: "/wholesale/deals?mode=quote",
      label: t("wholesale.pillCustomization", {
        defaultValue: "Customization from samples",
      }),
    },
    {
      href: "/wholesale/warehouses",
      label: t("wholesale.pillQuality", { defaultValue: "Quality management" }),
    },
  ];
  return (
    <div className="flex gap-2 overflow-x-auto bg-white px-3 py-2" data-testid="alibaba-filter-pills">
      {pills.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          className="shrink-0 rounded-full border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-1.5 text-[12px] font-semibold text-[#444]"
        >
          {p.label}
        </Link>
      ))}
    </div>
  );
}

export function AlibabaMobileBottomNav() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [location] = useLocation();
  const unread = useUnreadMessageCount();
  // Alibaba parity: Accueil · Local · Messagerie · Panier · Compte.
  // Local ALWAYS exits Wholesale into Flexa Market (retail/local marketplace).
  const items = [
    {
      href: "/wholesale",
      label: t("wholesale.navHome", { defaultValue: "Accueil" }),
      icon: Home,
      match: (p: string) => p === "/wholesale" || p === "/wholesale/",
    },
    {
      href: "/",
      label: t("wholesale.navLocal", { defaultValue: "Local" }),
      icon: Store,
      // Never "active" inside Wholesale — Local leaves the module for Market.
      match: (_p: string) => false,
      testId: "alibaba-nav-local-market",
    },
    {
      href: "/messages",
      label: t("wholesale.navMessages", { defaultValue: "Messagerie" }),
      icon: MessageCircle,
      match: (p: string) => p.startsWith("/messages") || p.startsWith("/wholesale/inquiries"),
      badge: unread,
    },
    {
      href: "/wholesale/orders",
      label: t("wholesale.navCart", { defaultValue: "Commandes" }),
      icon: ShoppingCart,
      match: (p: string) => p.startsWith("/wholesale/orders") || p.startsWith("/wholesale/quotes"),
    },
    {
      href: user ? "/wholesale/seller" : "/auth/login",
      label: t("wholesale.navMe", { defaultValue: "Compte" }),
      icon: User,
      match: (p: string) => p.startsWith("/wholesale/seller") || p.startsWith("/profile"),
    },
  ];

  return (
    <nav
      className="fixed bottom-3 left-1/2 z-40 flex w-[min(100%-1.5rem,420px)] -translate-x-1/2 items-center justify-between rounded-full border border-white/60 bg-white/92 px-2 py-2 shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop-blur-md lg:hidden"
      data-testid="alibaba-bottom-nav"
    >
      {items.map((item) => {
        const active = item.match(location);
        const Icon = item.icon;
        return (
          <Link
            key={`${item.label}-${item.href}`}
            href={item.href}
            className="relative flex min-w-[56px] flex-1 flex-col items-center gap-0.5 px-1 py-1"
            data-testid={"testId" in item && item.testId ? item.testId : undefined}
          >
            <span className="relative">
              <Icon
                className="h-5 w-5"
                style={{ color: active ? ALIBABA.orange : "#666" }}
                strokeWidth={active ? 2.4 : 1.8}
              />
              {item.badge && item.badge > 0 ? (
                <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF4D4F] px-1 text-[9px] font-bold text-white">
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              ) : null}
            </span>
            <span
              className="text-[9px] font-semibold"
              style={{ color: active ? ALIBABA.orange : "#666" }}
            >
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AlibabaPageFrame({
  children,
  searchValue,
  onSearchChange,
  onSearchSubmit,
  activeChip,
  categoryLinks,
  hideChips,
  trailing,
}: {
  children?: ReactNode;
  searchValue?: string;
  onSearchChange?: (v: string) => void;
  onSearchSubmit?: (q: string) => void;
  activeChip?: string;
  categoryLinks?: Array<{ slug: string; label: string; href?: string }>;
  hideChips?: boolean;
  trailing?: ReactNode;
}) {
  const [q, setQ] = useState(searchValue ?? "");
  useEffect(() => {
    if (searchValue != null) setQ(searchValue);
  }, [searchValue]);

  return (
    <>
      {/*
        Sticky chrome must be a direct descendant of the tall scroll parent
        (WholesaleShell), not wrapped in a short-height div — otherwise sticky
        releases as soon as that short parent leaves the scrollport.
      */}
      <div
        className="sticky top-0 z-40 border-b border-[#F0F0F0] bg-white/95 shadow-[0_1px_0_rgba(0,0,0,0.04)] backdrop-blur-md lg:hidden"
        data-testid="alibaba-page-frame"
        data-sticky-search="true"
      >
        <div className="flex items-center gap-2 px-3 pt-2">
          <Link href="/wholesale" className="shrink-0 text-[15px] font-extrabold text-[#222]">
            Flexa Wholesale
          </Link>
          <div className="ml-auto flex items-center gap-1">{trailing}</div>
        </div>
        <AlibabaModeTabs />
        <div className="px-3 pb-2 pt-1">
          <AlibabaSearchBar
            value={q}
            onChange={(v) => {
              setQ(v);
              onSearchChange?.(v);
            }}
            onSubmit={onSearchSubmit}
          />
        </div>
        {!hideChips && categoryLinks ? (
          <AlibabaCategoryChips categories={categoryLinks} activeSlug={activeChip} />
        ) : null}
      </div>
      {children}
    </>
  );
}
