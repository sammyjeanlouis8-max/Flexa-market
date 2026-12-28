import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { wholesaleSellerSettings } from "@/lib/wholesaleApi";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export default function WholesaleSellerHours() {
  const { t } = useTranslation();
  const [hours, setHours] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const settings = await wholesaleSellerSettings();
      const next: Record<string, string> = {};
      for (const d of DAYS) next[d] = settings.hours?.[d] || "09:00-17:00";
      setHours(next);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load hours");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setError(null);
    setOk(false);
    try {
      const current = await wholesaleSellerSettings();
      await wholesaleSellerSettings({
        company: current.company || "",
        chatAuto: current.chatAuto !== false,
        showStock: current.showStock !== false,
        logoUrl: current.logoUrl ?? null,
        coverUrl: current.coverUrl ?? null,
        hours,
      });
      setOk(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.hoursTitle", { defaultValue: "Depot hours" })}
        subtitle={t("wholesale.hoursSubtitle", {
          defaultValue: "Pickup window shown with your depot profile",
        })}
      >
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-11 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        ) : (
          <div className="max-w-lg space-y-3">
            {error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}
            {ok && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                {t("wholesale.hoursSaved", { defaultValue: "Hours saved." })}
              </p>
            )}
            {DAYS.map((d) => (
              <label key={d} className="flex items-center gap-3">
                <span className="w-24 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  {t(`wholesale.day.${d}`, { defaultValue: d })}
                </span>
                <input
                  value={hours[d] || ""}
                  onChange={(e) => setHours((prev) => ({ ...prev, [d]: e.target.value }))}
                  placeholder="09:00-17:00 or closed"
                  className="h-11 flex-1 rounded-xl border border-border bg-white px-3 text-sm outline-none focus:border-[#005C40]"
                />
              </label>
            ))}
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="mt-2 h-11 rounded-xl bg-[#005C40] px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              {saving
                ? t("wholesale.saving", { defaultValue: "Saving…" })
                : t("wholesale.saveHours", { defaultValue: "Save hours" })}
            </button>
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
