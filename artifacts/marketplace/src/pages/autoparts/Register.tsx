import { useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { registerAutopartsStore } from "@/lib/autopartsApi";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";

export default function AutopartsRegisterPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    description: "",
    phone: "",
    email: "",
    country: "Haiti",
    city: "",
    streetAddress: "",
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await registerAutopartsStore(form);
      setLocation("/autoparts/register/status");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.registerTitle", { defaultValue: "Register your Autoparts store" })}
        subtitle={t("autoparts.registerSubtitle", {
          defaultValue: "Soumettez votre boutique pour validation Flexa.",
        })}
      >
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
          {(
            [
              ["name", t("autoparts.storeName", { defaultValue: "Nom de la boutique" })],
              ["phone", t("autoparts.phone", { defaultValue: "Téléphone" })],
              ["email", t("autoparts.email", { defaultValue: "Email" })],
              ["city", t("autoparts.city", { defaultValue: "Ville" })],
              ["streetAddress", t("autoparts.address", { defaultValue: "Adresse" })],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="block space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">{label}</span>
              <input
                required={key === "name" || key === "city" || key === "phone"}
                value={form[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[hsl(152,45%,40%)]/40"
              />
            </label>
          ))}
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("autoparts.country", { defaultValue: "Pays" })}
            </span>
            <select
              value={form.country}
              onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
            >
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("autoparts.description", { defaultValue: "Description" })}
            </span>
            <textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm outline-none"
            />
          </label>
          {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[hsl(152,45%,32%)] py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy
              ? t("common.loading", { defaultValue: "Loading…" })
              : t("autoparts.submitRegistration", { defaultValue: "Soumettre" })}
          </button>
          <Link href="/autoparts/register/status" className="block text-center text-xs font-semibold text-[hsl(152,45%,35%)]">
            {t("autoparts.viewStatus", { defaultValue: "Voir le statut" })}
          </Link>
        </form>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
