import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { fetchMyAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";

export default function AutopartsRegisterStatusPage() {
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
          setStores([]);
          setError(e.message || "Error");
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
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.registrationStatus", { defaultValue: "Statut d'inscription" })}
        subtitle={t("autoparts.registrationStatusSub", {
          defaultValue: "Suivez la validation de votre boutique.",
        })}
      >
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error ? (
          <AutopartsEmpty
            title={t("autoparts.loadError", { defaultValue: "Could not load" })}
            body={error}
            action={
              <Link href="/autoparts/register" className="text-sm font-bold text-[hsl(152,45%,35%)]">
                {t("autoparts.registerCta", { defaultValue: "Register your Autoparts store" })}
              </Link>
            }
          />
        ) : stores.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.noRegistration", { defaultValue: "Aucune inscription" })}
            body={t("autoparts.noRegistrationBody", {
              defaultValue: "Vous n'avez pas encore soumis de boutique Autoparts.",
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
          <div className="space-y-3">
            {stores.map((store) => (
              <article key={store.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-4">
                <p className="font-bold">{store.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {store.city}, {store.country}
                </p>
                <p className="mt-2 inline-flex rounded-full bg-[hsl(152,40%,94%)] px-2.5 py-1 text-[11px] font-bold uppercase text-[hsl(152,45%,28%)]">
                  {store.status || store.identityStatus || "pending"}
                </p>
                {(store.status === "approved" || store.status === "active") && (
                  <Link
                    href="/autoparts/merchant"
                    className="mt-3 block text-xs font-bold text-[hsl(152,45%,35%)]"
                  >
                    {t("autoparts.openDashboard", { defaultValue: "Ouvrir le tableau de bord" })} →
                  </Link>
                )}
              </article>
            ))}
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
