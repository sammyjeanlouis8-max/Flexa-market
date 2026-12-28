import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { PackagePlus, Plus } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleSellerQuickActions } from "@/components/wholesale/WholesaleSellerQuickActions";
import {
  WholesaleEmpty,
  WholesaleListCard,
  WholesaleShell,
  WholesaleStat,
} from "@/components/wholesale/WholesaleShell";
import {
  wholesaleBtnAccent,
  wholesaleBtnPrimary,
} from "@/components/wholesale/wholesaleButtons";
import {
  fetchWholesaleInquiries,
  fetchWholesaleSellerStats,
  type WholesaleInquiry,
  type WholesaleSellerStats,
} from "@/lib/wholesaleApi";

export default function WholesaleSellerDashboard() {
  const { t } = useTranslation();
  const links = [
    { href: "/wholesale/seller", label: t("wholesale.myListings", { defaultValue: "My listings" }) },
    { href: "/wholesale/seller/warehouse", label: t("wholesale.myWarehouses", { defaultValue: "My Warehouses" }) },
    { href: "/wholesale/seller/inventory", label: t("wholesale.inventory", { defaultValue: "Inventory" }) },
    { href: "/wholesale/seller/inquiries", label: t("wholesale.buyerChats", { defaultValue: "Buyer chats" }) },
    { href: "/wholesale/seller/customers", label: t("wholesale.customers", { defaultValue: "Customers" }) },
    { href: "/wholesale/seller/earnings", label: t("wholesale.earnings", { defaultValue: "Earnings" }) },
    { href: "/wholesale/seller/plans", label: t("wholesale.plans", { defaultValue: "Plans" }) },
    { href: "/wholesale/seller/settings", label: t("wholesale.settings", { defaultValue: "Settings" }) },
    { href: "/wholesale/seller/media", label: t("wholesale.media", { defaultValue: "Media" }) },
    { href: "/wholesale/seller/hours", label: t("wholesale.hours", { defaultValue: "Hours" }) },
    { href: "/wholesale/seller/boost", label: t("wholesale.boost", { defaultValue: "Boost" }) },
    { href: "/wholesale/seller/availability", label: t("wholesale.availability", { defaultValue: "Availability" }) },
    { href: "/wholesale/seller/team", label: t("wholesale.team", { defaultValue: "Team" }) },
  ];
  const [stats, setStats] = useState<WholesaleSellerStats | null>(null);
  const [recent, setRecent] = useState<WholesaleInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([fetchWholesaleSellerStats(), fetchWholesaleInquiries("seller")])
      .then(([s, inquiries]) => {
        if (cancelled) return;
        setStats(s);
        setRecent(inquiries.slice(0, 8));
        setError(null);
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setError(err.message);
          setStats(null);
          setRecent([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.sellerDashTitle", { defaultValue: "Seller dashboard" })}
        subtitle={t("wholesale.sellerDashSubtitle", {
          defaultValue: "Monitor depot stock and chat deals — no cart orders.",
        })}
        dense
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link
              href="/wholesale/seller?new=1"
              className={wholesaleBtnAccent}
              data-testid="wholesale-header-add-product"
            >
              <PackagePlus className="h-4 w-4" />
              {t("wholesale.addProduct", { defaultValue: "Add Product" })}
            </Link>
            <Link
              href="/wholesale/seller/warehouse?new=1"
              className={wholesaleBtnPrimary}
              data-testid="wholesale-header-add-warehouse"
            >
              <Plus className="h-4 w-4" />
              {t("wholesale.addWarehouse", { defaultValue: "Add Warehouse" })}
            </Link>
          </div>
        }
      >
        <WholesaleSellerQuickActions warehouseCount={stats?.warehouses.total ?? 0} />

        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {loading ? (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        ) : stats ? (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="wholesale-seller-stats">
            <WholesaleStat label={t("wholesale.active", { defaultValue: "Active" })} value={stats.listings.active} />
            <WholesaleStat label={t("wholesale.drafts", { defaultValue: "Drafts" })} value={stats.listings.draft} />
            <WholesaleStat label={t("wholesale.verifiedDepots", { defaultValue: "Verified depots" })} value={stats.warehouses.verified} />
            <WholesaleStat label={t("wholesale.openChats", { defaultValue: "Open chats" })} value={stats.openInquiries} />
          </div>
        ) : null}

        {stats?.sellableCountries?.length ? (
          <p className="mb-3 text-xs text-muted-foreground">
            {t("wholesale.sellableCountries", { defaultValue: "Sellable countries" })}:{" "}
            {stats.sellableCountries.join(", ")}
          </p>
        ) : !loading ? (
          <p className="mb-3 text-xs font-semibold text-amber-700">
            {t("wholesale.noVerifiedWarehousesYet", {
              defaultValue: "No verified warehouses yet — register a depot before publishing.",
            })}
          </p>
        ) : null}

        <div className="mb-4 flex flex-wrap gap-2">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="inline-flex h-10 w-fit items-center rounded-lg border border-border/80 bg-white px-4 text-[12px] font-bold text-foreground hover:border-[#105D33]/35 hover:bg-[#ECFDF5] dark:bg-[hsl(152,16%,12%)]"
            >
              {l.label}
            </Link>
          ))}
        </div>

        <h2 className="mb-2 text-sm font-bold">
          {t("wholesale.recentChatActivity", { defaultValue: "Recent chat activity" })}
        </h2>
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noRecentChats", { defaultValue: "No recent chats" })}
            body={t("wholesale.noRecentChatsBody", {
              defaultValue: "Inbound buyer chats will appear here. Demo activity is never shown.",
            })}
          />
        ) : (
          <div className="space-y-2">
            {recent.map((q) => (
              <WholesaleListCard
                key={q.id}
                href={q.conversationId ? `/messages/${q.conversationId}` : "/wholesale/seller/inquiries"}
                title={q.productTitle || "Wholesale inquiry"}
                meta={`Qty ${q.qty} · ${q.status}`}
                badge="Chat"
              />
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
