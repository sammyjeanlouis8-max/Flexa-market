import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  fetchWholesaleProducts,
  formatMoney,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";

export default function WholesaleSellerArchived() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [items, setItems] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setItems([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchWholesaleProducts({ mine: true, status: "archived", limit: 100 })
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load archived listings");
          setItems([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.archivedTitle", { defaultValue: "Archived listings" })}
        subtitle={t("wholesale.archivedSubtitle", {
          defaultValue: "Inactive wholesale products.",
        })}
        actions={
          <Link
            href="/wholesale/seller"
            className="inline-flex h-10 items-center rounded-full border border-[#005C40]/30 px-4 text-sm font-bold text-[#005C40]"
          >
            {t("wholesale.myProducts", { defaultValue: "My Products" })}
          </Link>
        }
      >
        {loading ? (
          <div className="space-y-2" data-testid="wholesale-archived-loading">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        ) : error ? (
          <WholesaleEmpty title={t("common.error", { defaultValue: "Error" })} body={error} />
        ) : items.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noArchived", { defaultValue: "No archived listings" })}
            body={t("wholesale.noArchivedBody", {
              defaultValue:
                "Archived depot stock will appear here when you archive a live listing.",
            })}
            action={
              <Link
                href="/wholesale/seller"
                className="inline-flex rounded-full bg-[#005C40] px-4 py-2 text-sm font-bold text-white"
              >
                {t("wholesale.myProducts", { defaultValue: "My Products" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2" data-testid="wholesale-archived-list">
            {items.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-white px-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{p.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatMoney(p.unitPrice, p.currency)}
                    {p.country ? ` · ${p.country}` : ""}
                    {p.warehouseName ? ` · ${p.warehouseName}` : ""}
                  </p>
                </div>
                <Link
                  href={`/wholesale/seller/products/${p.id}/edit`}
                  className="inline-flex items-center rounded-full border border-[hsl(152,30%,78%)] bg-[hsl(152,35%,96%)] px-3 py-1.5 text-xs font-bold text-[hsl(152,45%,28%)]"
                  data-testid={`wholesale-archived-edit-${p.id}`}
                >
                  {t("common.edit", { defaultValue: "Edit" })}
                </Link>
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
