import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import {
  DollarSign,
  Package,
  Plus,
  Settings,
  Star,
  Store,
} from "lucide-react";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMyAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";

function ActionTile({
  href,
  icon: Icon,
  label,
}: {
  href: string;
  icon: typeof Package;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 shadow-sm transition-colors hover:bg-[#ECFDF5]/50"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#146C43]">
        <Icon className="h-5 w-5" />
      </span>
      <span className="text-sm font-bold text-[hsl(152,65%,18%)]">{label}</span>
    </Link>
  );
}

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

  const active = stores.find((s) => s.status === "approved") || stores[0];

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("nav.myAccount", { defaultValue: "My Account" })}
        subtitle={t("autoparts.merchantSubtitle", {
          defaultValue: "Gérez votre boutique et votre inventaire.",
        })}
      >
        {loading ? (
          <div className="space-y-4" aria-busy="true">
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-11 w-full max-w-xs rounded-xl" />
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {[...Array(6)].map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-2xl" />
              ))}
            </div>
          </div>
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
                className="inline-flex h-11 items-center justify-center rounded-xl bg-[#105D33] px-5 text-sm font-bold text-white shadow-sm hover:bg-[#0d4c29]"
              >
                {t("autoparts.register", { defaultValue: "Add Store" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[hsl(152,30%,82%)] bg-gradient-to-br from-[#ECFDF5] via-white to-white p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#105D33] text-white shadow-sm">
                  <Store className="h-6 w-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#146C43]">
                    {t("autoparts.yourStore", { defaultValue: "Votre boutique" })}
                  </p>
                  <p className="mt-0.5 text-lg font-black text-[hsl(152,65%,18%)]">{active.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {active.status} · {active.city}, {active.country}
                  </p>
                </div>
              </div>
            </div>

            {active.status === "approved" ? (
            <Link
              href={`/autoparts/merchant/add-product?storeId=${active.id}`}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#ea6c0f] sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              {t("autoparts.addProduct", { defaultValue: "Ajouter un produit" })}
            </Link>
            ) : null}

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <ActionTile
                href="/autoparts/merchant/edit"
                icon={Settings}
                label={t("autoparts.editStore", { defaultValue: "Edit store profile" })}
              />
              <ActionTile
                href={`/autoparts/merchant/inventory?storeId=${active.id}`}
                icon={Package}
                label={t("autoparts.inventory", { defaultValue: "Inventaire" })}
              />
              <ActionTile
                href={`/autoparts/merchant/${active.id}/revenue`}
                icon={DollarSign}
                label={t("autoparts.revenue", { defaultValue: "Revenue" })}
              />
              <ActionTile
                href={`/autoparts/merchant/${active.id}/reviews`}
                icon={Star}
                label={t("autoparts.reviews", { defaultValue: "Reviews" })}
              />
              <ActionTile
                href="/autoparts/orders?scope=store"
                icon={Package}
                label={t("autoparts.storeOrders", { defaultValue: "Store orders" })}
              />
              <ActionTile
                href="/autoparts/merchant/requests"
                icon={Package}
                label={t("autoparts.partsRequests", { defaultValue: "Parts requests" })}
              />
              <ActionTile
                href="/autoparts/register/status"
                icon={Settings}
                label={t("autoparts.viewStatus", { defaultValue: "Voir le statut" })}
              />
            </div>
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}