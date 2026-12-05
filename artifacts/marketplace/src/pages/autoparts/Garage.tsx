import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  addAutopartsGarageVehicle,
  deleteAutopartsGarageVehicle,
  fetchAutopartsGarage,
  type AutopartsGarageVehicle,
} from "@/lib/autopartsApi";

export default function AutopartsGaragePage() {
  const { t } = useTranslation();
  const [vehicles, setVehicles] = useState<AutopartsGarageVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ make: "", model: "", year: "", nickname: "" });

  async function load() {
    setLoading(true);
    try {
      setVehicles(await fetchAutopartsGarage());
      setError(null);
    } catch (e) {
      setVehicles([]);
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function addVehicle(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await addAutopartsGarageVehicle({
        make: form.make,
        model: form.model,
        year: Number(form.year),
        nickname: form.nickname || undefined,
      });
      setForm({ make: "", model: "", year: "", nickname: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    setBusy(true);
    try {
      await deleteAutopartsGarageVehicle(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.myGarage", { defaultValue: "Mon garage" })}
        subtitle={t("autoparts.myGarageSub", {
          defaultValue: "Véhicules enregistrés pour la compatibilité.",
        })}
      >
        <form onSubmit={addVehicle} className="mb-4 grid gap-2 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3 sm:grid-cols-4">
          <input
            required
            placeholder={t("autoparts.make", { defaultValue: "Marque" })}
            value={form.make}
            onChange={(e) => setForm((f) => ({ ...f, make: e.target.value }))}
            className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm"
          />
          <input
            required
            placeholder={t("autoparts.model", { defaultValue: "Modèle" })}
            value={form.model}
            onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
            className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm"
          />
          <input
            required
            placeholder={t("autoparts.year", { defaultValue: "Année" })}
            value={form.year}
            onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
            className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[hsl(152,45%,32%)] px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            {t("autoparts.addVehicle", { defaultValue: "Ajouter" })}
          </button>
        </form>

        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error && vehicles.length === 0 ? (
          <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error} />
        ) : vehicles.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.emptyGarageTitle", { defaultValue: "Garage vide" })}
            body={t("autoparts.emptyGarageBody", {
              defaultValue: "Ajoutez un véhicule pour filtrer les pièces compatibles.",
            })}
          />
        ) : (
          <div className="space-y-2">
            {vehicles.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
              >
                <div>
                  <p className="text-sm font-bold">
                    {v.year} {v.make} {v.model}
                  </p>
                  {v.nickname && <p className="text-xs text-muted-foreground">{v.nickname}</p>}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove(v.id)}
                  className="text-xs font-bold text-red-600"
                >
                  {t("common.delete", { defaultValue: "Delete" })}
                </button>
              </div>
            ))}
          </div>
        )}
        {error && vehicles.length > 0 && (
          <p className="mt-3 text-sm font-semibold text-red-600">{error}</p>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
