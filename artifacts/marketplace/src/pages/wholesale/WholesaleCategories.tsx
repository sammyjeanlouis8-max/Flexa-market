import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { WHOLESALE_CATEGORIES, findWholesaleCategory } from "@/lib/wholesaleCategories";
import { fetchWholesaleProducts } from "@/lib/wholesaleApi";
import { useAuth } from "@/contexts/auth";

export default function WholesaleCategories() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const country = user?.country || "";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchWholesaleProducts({ country: country || undefined, limit: 100 })
      .then((products) => {
        if (cancelled) return;
        const map: Record<string, number> = {};
        for (const p of products) {
          const resolved = findWholesaleCategory(p.category);
          const key = resolved?.slug;
          if (!key) continue;
          map[key] = (map[key] || 0) + 1;
        }
        setCounts(map);
        setError(null);
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setCounts({});
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country]);

  return (
    <WholesalePageGate>
      <WholesaleShell
        title={t("wholesale.categoriesTitle", { defaultValue: "Categories" })}
        subtitle={t("wholesale.categoriesSubtitle", {
          defaultValue: "Browse wholesale by category — chat only.",
        })}
      >
        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {WHOLESALE_CATEGORIES.map((c) => {
              const count = counts[c.slug] ?? 0;
              return (
                <Link
                  key={c.slug}
                  href={`/wholesale/categories/${c.slug}`}
                  className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]"
                  data-testid={`wholesale-category-${c.slug}`}
                >
                  <p className="text-sm font-bold">{c.name}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    {c.subcategories.slice(0, 2).join(" · ")}
                    {c.subcategories.length > 2 ? "…" : ""}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {count > 0
                      ? `${count} listing${count === 1 ? "" : "s"}`
                      : t("wholesale.browseCategory", { defaultValue: "Browse listings" })}
                  </p>
                </Link>
              );
            })}
          </div>
        )}
        {!loading && !error && Object.keys(counts).length === 0 ? (
          <div className="mt-4">
            <WholesaleEmpty
              title={t("wholesale.noCategoryStock", { defaultValue: "No live category stock yet" })}
              body={t("wholesale.noCategoryStockBody", {
                defaultValue: "Categories stay available for browsing. Counts only appear from verified depot listings.",
              })}
            />
          </div>
        ) : null}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
