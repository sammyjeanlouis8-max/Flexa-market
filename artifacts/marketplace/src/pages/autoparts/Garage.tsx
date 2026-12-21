import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  addAutopartsGarageVehicle,
  decodeAutopartsVin,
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
  const [decoding, setDecoding] = useState(false);
  const [form, setForm] = useState({
    make: "",
    model: "",
    year: "",
    trim: "",
    engine: "",
    nickname: "",
    vin: "",
  });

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

  async function onDecodeVin() {
    const vin = form.vin.trim();
    if (!vin) {
      setError(
        t("autoparts.vinRequired", { defaultValue: "Enter a 17-character VIN to decode." }),
      );
      return;
    }
    setDecoding(true);
    setError(null);
    try {
      const decoded = await decodeAutopartsVin(vin);
      setForm((f) => ({
        ...f,
        vin: decoded.vin || f.vin,
        make: decoded.make || f.make,
        model: decoded.model || f.model,
        year: decoded.year != null ? String(decoded.year) : f.year,
        trim: decoded.trim || f.trim,
        engine: decoded.engine || f.engine,
      }));
      if (decoded.error) {
        setError(decoded.error);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("autoparts.vinDecodeFailed", { defaultValue: "VIN decode failed." }),
      );
    } finally {
      setDecoding(false);
    }
  }

  async function addVehicle(e: FormEvent) {
    e.preventDefault();
    if (busy || decoding) return;
    setBusy(true);
    try {
      await addAutopartsGarageVehicle({
        make: form.make,
        model: form.model,
        year: Number(form.year),
        trim: form.trim || undefined,
        engine: form.engine || undefined,
        nickname: form.nickname || undefined,
        vin: form.vin || undefined,
      });
      setForm({ make: "", model: "", year: "", trim: "", engine: "", nickname: "", vin: "" });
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
        <p className="mb-3 text-sm text-muted-foreground">
          {t("autoparts.garageHint", {
            defaultValue:
              "Save vehicles for faster part search. Decode a VIN to fill make, model, year, trim, and engine.",
          })}
        </p>

        <form
          onSubmit={addVehicle}
          className="mb-4 grid gap-2 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3 sm:grid-cols-4"
        >
          <div className="sm:col-span-3 flex gap-2">
            <input
              data-testid="autoparts-garage-vin"
              placeholder={t("autoparts.vinPlaceholder", { defaultValue: "VIN (17 characters)" })}
              disabled={decoding || busy}
              value={form.vin}
              onChange={(e) => setForm((f) => ({ ...f, vin: e.target.value.toUpperCase() }))}
              maxLength={20}
              className="min-w-0 flex-1 rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm uppercase"
            />
            <button
              type="button"
              data-testid="autoparts-garage-decode-vin"
              disabled={decoding || busy}
              onClick={() => void onDecodeVin()}
              className="shrink-0 rounded-lg border border-[hsl(152,45%,32%)] px-3 py-2 text-sm font-bold text-[hsl(152,45%,32%)] disabled:opacity-60"
            >
              {decoding
                ? t("common.loading", { defaultValue: "…" })
                : t("autoparts.decodeVin", { defaultValue: "Decode VIN" })}
            </button>
          </div>
          <input
            required
            placeholder={t("autoparts.make", { defaultValue: "Marque" })}
            disabled={decoding}
            value={form.make}
            onChange={(e) => setForm((f) => ({ ...f, make: e.target.value }))}
            className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm"
          />
          <input
            required
            placeholder={t("autoparts.model", { defaultValue: "Modèle" })}
            disabled={decoding}
            value={form.model}
            onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
            className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm"
          />
          <input
            required
            type="number"
            min={1886}
            max={new Date().getFullYear() + 1}
            placeholder={t("autoparts.year", { defaultValue: "Année" })}
            disabled={decoding}
            value={form.year}
            onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
            className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm"
          />
          <input
            placeholder={t("autoparts.trimOptional", { defaultValue: "Trim (optional)" })}
            disabled={decoding}
            value={form.trim}
            onChange={(e) => setForm((f) => ({ ...f, trim: e.target.value }))}
            className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm"
          />
          <input
            placeholder={t("autoparts.engineOptional", { defaultValue: "Engine (optional)" })}
            disabled={decoding}
            value={form.engine}
            onChange={(e) => setForm((f) => ({ ...f, engine: e.target.value }))}
            className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm"
          />
          <input
            placeholder={t("autoparts.nicknameOptional", { defaultValue: "Nickname (optional)" })}
            value={form.nickname}
            onChange={(e) => setForm((f) => ({ ...f, nickname: e.target.value }))}
            className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy || decoding}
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
                  {v.vin && <p className="text-xs text-muted-foreground">VIN {v.vin}</p>}
                  {(v.trim || v.engine) && (
                    <p className="text-xs text-muted-foreground">
                      {[v.trim, v.engine].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  <a className="mt-2 inline-block text-sm font-bold text-[#287A55]" href={`/autoparts/categories?${new URLSearchParams({
                    make: v.make, model: v.model, year: String(v.year), engine: v.engine || "", trim: v.trim || "",
                  })}`}>{t("autoparts.search", { defaultValue: "Search parts" })}</a>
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
