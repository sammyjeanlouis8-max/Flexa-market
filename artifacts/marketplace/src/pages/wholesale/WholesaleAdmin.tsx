import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell, WholesaleStat } from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleAdminOverview } from "@/lib/wholesaleApi";

const LINKS = [
  { href: "/wholesale/admin/products", labelKey: "wholesale.allProducts" as const },
  { href: "/wholesale/admin/sellers", labelKey: "wholesale.sellers" as const },
  { href: "/wholesale/admin/warehouses", labelKey: "wholesale.depots" as const },
];

export default function WholesaleAdmin() {
  const { t } = useTranslation();
  const [stats, setStats] = useState<Awaited<ReturnType<typeof fetchWholesaleAdminOverview>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchWholesaleAdminOverview()
      .then((data) => {
        if (!cancelled) {
          setStats(data);
          setError(null);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setStats(null);
          setError(err.message);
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
        title={t("wholesale.adminTitle", { defaultValue: "Wholesale admin" })}
        subtitle={t("wholesale.adminSubtitle")}
      >
        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted/70" />
            ))
          ) : stats ? (
            <>
              <WholesaleStat label={t("wholesale.products")} value={stats.products.total} />
              <WholesaleStat label={t("wholesale.sellers")} value={stats.sellers} />
              <WholesaleStat label={t("wholesale.depots")} value={stats.warehouses.total} />
              <WholesaleStat
                label={t("wholesale.pending", { defaultValue: "Pending depots" })}
                value={stats.warehouses.pending}
              />
            </>
          ) : (
            <>
              <WholesaleStat label={t("wholesale.products")} value="—" />
              <WholesaleStat label={t("wholesale.sellers")} value="—" />
              <WholesaleStat label={t("wholesale.depots")} value="—" />
              <WholesaleStat label={t("wholesale.pending", { defaultValue: "Pending depots" })} value="—" />
            </>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-xl border border-border/70 bg-white px-4 py-4 text-center text-sm font-bold dark:bg-[hsl(152,16%,12%)]"
            >
              {t(l.labelKey)}
            </Link>
          ))}
        </div>
      </WholesaleShell>
    </WholesalePageGate>
  );
}
