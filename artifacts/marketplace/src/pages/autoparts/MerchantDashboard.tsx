import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Package, Plus, Settings } from "lucide-react";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { fetchMyAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";

export default function AutopartsMerchantDashboardPage() {
  const { t } = useTranslation();
  const [stores, setStores] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMyAutopartsStores()
      .then((rows) => {
        if (!cancelled) {
          setStores(rows);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setError(e.message || "Error");
          setStores([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const active = stores.find((s) => s.status === "approved" || s.status === "active") || stores[0];

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.merchantTitle", { defaultValue: "Autoparts Center" })}
        subtitle={t("autoparts.merchantSubtitle", {
          defaultValue: "Gérez votre boutique et votre inventaire.",
        })}
      >
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error ? (
          <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error} />
        ) : !active ? (
          <AutopartsEmpty
            title={t("autoparts.noStoreYet", { defaultValue: "Pas encore de boutique" })}
            body={t("autoparts.noStoreYetBody", {
              defaultValue: "Inscrivez votre boutique Autoparts pour commencer.",
            })}
            action={
              <Link
                href="/autoparts/register"
                className="rounded-full bg-[hsl(152,45%,32%)] px-4 py-2 text-xs font-bold text-white"
              >
                {t("autoparts.register", { defaultValue: "S'inscrire" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">
                {t("autoparts.yourStore", { defaultValue: "Votre boutique" })}
              </p>
              <p className="mt-1 text-lg font-black">{active.name}</p>
              <p className="text-xs text-muted-foreground">
                {active.status} · {active.city}, {active.country}
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <Link
                href="/autoparts/merchant/edit"
                className="flex items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 text-sm font-bold"
              >
                <Settings className="h-4 w-4 text-[hsl(152,45%,35%)]" />
                {t("autoparts.editStore", { defaultValue: "Edit store profile" })}
              </Link>
              <Link
                href={`/autoparts/merchant/add-product?storeId=${active.id}`}
                className="flex items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 text-sm font-bold"
              >
                <Plus className="h-4 w-4 text-[hsl(152,45%,35%)]" />
                {t("autoparts.addProduct", { defaultValue: "Ajouter un produit" })}
              </Link>
              <Link
                href={`/autoparts/merchant/inventory?storeId=${active.id}`}
                className="flex items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 text-sm font-bold"
              >
                <Package className="h-4 w-4 text-[hsl(152,45%,35%)]" />
                {t("autoparts.inventory", { defaultValue: "Inventaire" })}
              </Link>
              <Link
                href={`/autoparts/merchant/${active.id}/revenue`}
                className="flex items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 text-sm font-bold"
              >
                <Package className="h-4 w-4 text-[hsl(152,45%,35%)]" />
                {t("autoparts.revenue", { defaultValue: "Revenue" })}
              </Link>
              <Link
                href={`/autoparts/merchant/${active.id}/reviews`}
                className="flex items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 text-sm font-bold"
              >
                <Package className="h-4 w-4 text-[hsl(152,45%,35%)]" />
                {t("autoparts.reviews", { defaultValue: "Reviews" })}
              </Link>
              <Link
                href="/autoparts/register/status"
                className="flex items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 text-sm font-bold"
              >
                <Settings className="h-4 w-4 text-[hsl(152,45%,35%)]" />
                {t("autoparts.viewStatus", { defaultValue: "Voir le statut" })}
              </Link>
            </div>
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
