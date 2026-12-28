import { useEffect, useMemo, useState } from "react";
import { useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchAutopartsGarage,
  fetchAutopartsListing,
  fetchAutopartsSearch,
  type AutopartsGarageVehicle,
  type AutopartsListing,
} from "@/lib/autopartsApi";

export default function AutopartsCompatibilityPage() {
  const { t } = useTranslation();
  const search = useSearch();
  const listingId = useMemo(() => new URLSearchParams(search).get("listingId"), [search]);
  const [listing, setListing] = useState<AutopartsListing | null>(null);
  const [vehicles, setVehicles] = useState<AutopartsGarageVehicle[]>([]);
  const [matches, setMatches] = useState<AutopartsListing[]>([]);
  const [vehicleId, setVehicleId] = useState("");
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMatches([]);
    Promise.all([
      listingId ? fetchAutopartsListing(listingId) : Promise.resolve(null),
      fetchAutopartsGarage(),
    ])
      .then(async ([item, garage]) => {
        if (cancelled) return;
        setListing(item);
        setVehicles(garage);
        const primary = garage.find((v) => String(v.id) === vehicleId);
        if (primary) {
          const res = await fetchAutopartsSearch({
            listingId: listingId ? Number(listingId) : undefined,
            vehicleEngine: primary.engine || undefined,
            vehicleTrim: primary.trim || undefined,
            vehicleMake: primary.make,
            vehicleModel: primary.model,
            vehicleYear: primary.year,
            limit: 20,
          });
          if (!cancelled) setMatches(res.listings);
        } else {
          setMatches([]);
        }
        if (!cancelled) setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message || "Error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [listingId, vehicleId, retry]);

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.compatibility", { defaultValue: "Compatibilité" })}
        subtitle={t("autoparts.compatibilitySub", {
          defaultValue: "Vérifiez les pièces par rapport à votre garage.",
        })}
      >
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error ? (
          <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error}
            action={<button type="button" onClick={() => setRetry((n) => n + 1)}>{t("common.retry", { defaultValue: "Retry" })}</button>} />
        ) : vehicles.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.emptyGarageTitle", { defaultValue: "Garage vide" })}
            body={t("autoparts.emptyGarageBody", {
              defaultValue: "Ajoutez un véhicule pour filtrer les pièces compatibles.",
            })}
          />
        ) : (
          <div className="space-y-4">
            {listing && (
              <p className="rounded-xl bg-white px-3 py-2 text-sm border border-[hsl(152,20%,88%)]">
                {t("autoparts.checkingFor", { defaultValue: "Produit :" })} <strong>{listing.title}</strong>
              </p>
            )}
            <label className="block text-sm font-medium">
              {t("autoparts.usingVehicle", { defaultValue: "Véhicule" })}
              <select className="mt-2 block w-full rounded-lg border p-3" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                <option value="">{t("autoparts.chooseVehicle", { defaultValue: "Select a vehicle" })}</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>
                  {[v.nickname, v.year, v.make, v.model, v.engine, v.trim].filter(Boolean).join(" ")}
                </option>)}
              </select>
            </label>
            {!vehicleId ? null : matches.length === 0 ? (
              <AutopartsEmpty
                title={t("autoparts.noCompatible", { defaultValue: "Aucun résultat compatible" })}
                body={t("autoparts.noCompatibleBody", {
                  defaultValue: "Aucune pièce compatible trouvée pour ce véhicule pour le moment.",
                })}
              />
            ) : (
              matches.map((m) => (
                <div key={m.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3 text-sm font-bold">
                  {m.title}
                </div>
              ))
            )}
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
