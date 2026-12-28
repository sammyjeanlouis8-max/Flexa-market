import { useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { createAutopartsRequest } from "@/lib/autopartsApi";

export default function AutopartsRequestPartPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    vehicleMake: "",
    vehicleModel: "",
    vehicleYear: "",
    oemNumber: "",
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createAutopartsRequest({
        ...form,
        vehicleYear: form.vehicleYear ? Number(form.vehicleYear) : undefined,
      });
      setLocation("/autoparts/requests");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.requestPart", { defaultValue: "Demande de pièce" })}
        subtitle={t("autoparts.requestPartSub", {
          defaultValue: "Décrivez la pièce — les boutiques peuvent proposer une offre.",
        })}
      >
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
          {(
            [
              ["title", t("autoparts.partNeeded", { defaultValue: "Pièce recherchée" }), true],
              ["vehicleMake", t("autoparts.make", { defaultValue: "Marque véhicule" }), false],
              ["vehicleModel", t("autoparts.model", { defaultValue: "Modèle" }), false],
              ["vehicleYear", t("autoparts.year", { defaultValue: "Année" }), false],
              ["oemNumber", t("autoparts.oem", { defaultValue: "N° OEM" }), false],
            ] as const
          ).map(([key, label, required]) => (
            <label key={key} className="block space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">{label}</span>
              <input
                required={required}
                value={form[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
              />
            </label>
          ))}
          <textarea
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            rows={3}
            placeholder={t("autoparts.description", { defaultValue: "Description" })}
            className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
          />
          {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[hsl(152,45%,32%)] py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy
              ? t("common.loading", { defaultValue: "Loading…" })
              : t("autoparts.submitRequest", { defaultValue: "Envoyer la demande" })}
          </button>
        </form>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
