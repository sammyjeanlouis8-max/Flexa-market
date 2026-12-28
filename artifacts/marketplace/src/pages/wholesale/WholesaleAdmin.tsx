import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell, WholesaleStat } from "@/components/wholesale/WholesaleShell";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import ModulePublicationReviewCounters from "@/components/admin/ModulePublicationReviewCounters";
import {
  fetchWholesaleAdminOverview,
  type WholesaleAdminOverview,
} from "@/lib/wholesaleApi";

const LINKS: Array<{ href: string; labelKey: string; fallback: string }> = [
  { href: "/wholesale/admin/products", labelKey: "wholesale.allProducts", fallback: "Products" },
  { href: "/wholesale/admin/sellers", labelKey: "wholesale.sellers", fallback: "Sellers" },
  { href: "/wholesale/admin/warehouses", labelKey: "wholesale.depots", fallback: "Depots" },
  { href: "/wholesale/admin/categories", labelKey: "wholesale.categoriesTitle", fallback: "Categories" },
  { href: "/wholesale/admin/countries", labelKey: "wholesale.countries", fallback: "Countries" },
  { href: "/wholesale/admin/reports", labelKey: "wholesale.reports", fallback: "Reports" },
  { href: "/wholesale/admin/flags", labelKey: "wholesale.flags", fallback: "Flags" },
  { href: "/wholesale/admin/chats", labelKey: "wholesale.chats", fallback: "Chats" },
  {
    href: "/admin/international-business-documents",
    labelKey: "sellerVerification.adminTitle",
    fallback: "International Business Documents",
  },
];

export default function WholesaleAdmin() {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  const allowed = canAccessWholesaleAdmin(user);
  const [data, setData] = useState<WholesaleAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading) return;
    if (!allowed) setLocation("/wholesale");
  }, [allowed, isLoading, setLocation]);

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    setLoading(true);
    fetchWholesaleAdminOverview()
      .then((overview) => {
        if (!cancelled) {
          setData(overview);
          setError(null);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setData(null);
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [allowed]);

  if (isLoading || !allowed) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-sm text-muted-foreground">
        {t("common.loading", { defaultValue: "Loading…" })}
      </div>
    );
  }

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.adminTitle", { defaultValue: "Wholesale admin" })}
        subtitle={t("wholesale.adminSubtitle", {
          defaultValue: "Live depot verification and catalog ops — never fabricated totals.",
        })}
      >
        <ModulePublicationReviewCounters module="wholesale" />
        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}
        {loading ? (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : data ? (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <WholesaleStat label={t("wholesale.products", { defaultValue: "Products" })} value={data.products.total} />
            <WholesaleStat label={t("wholesale.sellers", { defaultValue: "Sellers" })} value={data.sellers} />
            <WholesaleStat label={t("wholesale.depots", { defaultValue: "Depots" })} value={data.warehouses.total} />
            <WholesaleStat
              label={t("wholesale.pendingDepots", { defaultValue: "Pending depots" })}
              value={data.warehouses.pending}
            />
          </div>
        ) : null}

        <div className="grid gap-2 sm:grid-cols-3">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-xl border border-border/70 bg-white px-4 py-4 text-center text-sm font-bold dark:bg-[hsl(152,16%,12%)]"
            >
              {t(l.labelKey, { defaultValue: l.fallback })}
            </Link>
          ))}
        </div>
      </WholesaleShell>
    </WholesalePageGate>
  );
}
