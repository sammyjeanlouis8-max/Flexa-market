import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleListCard,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import {
  fetchWholesaleProducts,
  formatMoney,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";

export default function WholesaleSearch() {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!submitted) {
      setProducts([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchWholesaleProducts({ q: submitted, limit: 40 })
      .then((rows) => {
        if (!cancelled) {
          setProducts(rows);
          setError(null);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setProducts([]);
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [submitted]);

  return (
    <WholesalePageGate>
      <WholesaleShell title={t("wholesale.searchTitle", { defaultValue: "Search wholesale" })}>
        <form
          className="relative mb-4"
          onSubmit={(e) => {
            e.preventDefault();
            setSubmitted(q.trim());
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("wholesale.searchPlaceholder", { defaultValue: "Search depot stock…" })}
            className="h-11 w-full rounded-xl border border-border bg-white pl-9 pr-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            data-testid="wholesale-search-page"
          />
        </form>
        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : !submitted ? (
          <WholesaleEmpty
            title={t("wholesale.searchHintTitle", { defaultValue: "Search verified depot stock" })}
            body={t("wholesale.searchHintBody", {
              defaultValue: "Results come from live wholesale listings — not demo catalogs.",
            })}
          />
        ) : products.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noSearchResults", { defaultValue: "No matching products" })}
            body={t("wholesale.noSearchResultsBody", {
              defaultValue: "Try another keyword or browse categories.",
            })}
          />
        ) : (
          <>
            <p className="mb-2 text-xs text-muted-foreground">
              {products.length} results · chat only
            </p>
            <div className="space-y-2">
              {products.map((p) => (
                <WholesaleListCard
                  key={p.id}
                  href={`/wholesale/products/${p.id}`}
                  title={p.title}
                  meta={`${formatMoney(p.unitPrice, p.currency)} · ${p.warehouseCity || p.city || p.country || "Depot"}`}
                  badge="Wholesale"
                />
              ))}
            </div>
          </>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
