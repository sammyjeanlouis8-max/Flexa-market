import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import {
  deliverySettingsCopy,
  deliverySettingsRequest,
  settingsForm,
  settingsPayload,
  type DeliverySettingsForm,
  type DeliverySettingsResponse,
} from "../../../../lib/marketplace-policy/market-delivery-settings";

export default function MarketDeliverySettings() {
  const { user, token } = useAuth();
  const { i18n } = useTranslation();
  const c = deliverySettingsCopy(i18n.language);
  const [data, setData] = useState<DeliverySettingsResponse | null>(null);
  const [form, setForm] = useState<DeliverySettingsForm | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setData(null);
    setForm(null);
    setError("");
    setMessage("");
    if (token)
      deliverySettingsRequest("/api", token)
        .then((result) => {
          if (!active || !("origins" in result)) return;
          setData(result);
          setForm(settingsForm(result));
        })
        .catch((e) => {
          if (active) setError(e instanceof Error ? e.message : c.error);
        });
    return () => {
      active = false;
    };
  }, [token, retry]);

  const save = async () => {
    if (!token || !data || !form || busy) return;
    const payload = settingsPayload(form, data);
    if (!payload) {
      setError(c.invalid);
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await deliverySettingsRequest("/api", token, payload);
      setMessage(c.saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : c.error);
    } finally {
      setBusy(false);
    }
  };
  const control =
    "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-foreground";
  const field = (label: string, value: string, change: (v: string) => void) => (
    <label className="block space-y-1 text-sm font-medium">
      <span>{label}</span>
      <input
        className={control}
        value={value}
        inputMode="decimal"
        onChange={(e) => change(e.target.value)}
        disabled={busy}
      />
    </label>
  );

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 pb-24 pt-5">
      <Link
        href="/settings"
        className="text-sm text-emerald-700 dark:text-emerald-300"
      >
        ‹ Settings
      </Link>
      <h1 className="text-2xl font-bold">{c.title}</h1>
      <p className="rounded-lg border p-3 text-sm text-muted-foreground">
        {c.preview}
      </p>
      {!user || !token ? (
        <Link href="/auth/login" className="text-emerald-700">
          {c.signIn}
        </Link>
      ) : (
        <>
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-400 p-3 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          )}
          {message && (
            <p
              role="status"
              className="text-sm text-emerald-700 dark:text-emerald-300"
            >
              {message}
            </p>
          )}
          {!data || !form ? (
            error ? (
              <button
                type="button"
                onClick={() => setRetry((n) => n + 1)}
                className="underline"
              >
                {c.retry}
              </button>
            ) : (
              <p role="status">{c.loading}</p>
            )
          ) : (
            <form
              className="space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <p className="text-sm font-medium">
                {data.country} · {data.currency}
              </p>
              {data.needsReview && (
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  {c.review}
                </p>
              )}
              <label className="block space-y-2 text-sm font-medium">
                {c.origin}
                <select
                  className={control}
                  value={form.originAddressId ?? ""}
                  disabled={busy}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      originAddressId: e.target.value
                        ? Number(e.target.value)
                        : null,
                    })
                  }
                >
                  <option value="">—</option>
                  {data.origins.map((origin) => (
                    <option key={origin.id} value={origin.id}>
                      {origin.label} · {origin.street}, {origin.city}
                    </option>
                  ))}
                </select>
              </label>
              {!data.origins.length && <p className="text-sm">{c.noOrigin}</p>}
              <Link
                href="/settings/ship-from"
                className="inline-block text-sm font-medium text-emerald-700 underline dark:text-emerald-300"
              >
                {c.manage}
              </Link>
              <label className="flex items-center gap-3 py-2">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  disabled={busy}
                  className="h-5 w-5 accent-emerald-700"
                  onChange={(e) =>
                    setForm({ ...form, enabled: e.target.checked })
                  }
                />
                {c.enabled}
              </label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {field(c.max, form.maxMiles, (v) =>
                  setForm({ ...form, maxMiles: v }),
                )}
                {field(c.free, form.freeMiles, (v) =>
                  setForm({ ...form, freeMiles: v }),
                )}
              </div>
              <section className="space-y-3" aria-label={c.rates}>
                <h2 className="font-semibold">{c.rates}</h2>
                <p className="text-sm text-muted-foreground">{c.help}</p>
                {form.tiers.map((tier, index) => (
                  <fieldset
                    key={index}
                    className="space-y-2 rounded-xl border p-3"
                  >
                    <legend className="px-1 text-sm font-medium">
                      {c.rates} {index + 1}
                    </legend>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {(["from", "to", "fee"] as const).map((key) => (
                        <div key={key}>
                          {field(
                            key === "fee"
                              ? `${c.fee} (${data.currency})`
                              : c[key],
                            tier[key],
                            (v) => {
                              setForm({
                                ...form,
                                tiers: form.tiers.map((row, i) =>
                                  i === index ? { ...row, [key]: v } : row,
                                ),
                              });
                            },
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`${c.remove} ${index + 1}`}
                      className="py-2 text-sm text-red-700 dark:text-red-300"
                      onClick={() =>
                        setForm({
                          ...form,
                          tiers: form.tiers.filter((_, i) => index !== i),
                        })
                      }
                    >
                      {c.remove}
                    </button>
                  </fieldset>
                ))}
                <button
                  type="button"
                  disabled={busy || form.tiers.length >= 50}
                  className="rounded-lg border px-4 py-2.5 font-medium"
                  onClick={() =>
                    setForm({
                      ...form,
                      tiers: [
                        ...form.tiers,
                        {
                          from:
                            form.tiers.at(-1)?.to ?? (form.freeMiles || "0"),
                          to: "",
                          fee: "",
                        },
                      ],
                    })
                  }
                >
                  + {c.add}
                </button>
              </section>
              <button
                type="submit"
                disabled={busy || !data.origins.length}
                className="w-full rounded-xl bg-[#146C43] px-4 py-3 font-semibold text-white disabled:opacity-50"
              >
                {busy ? c.loading : c.save}
              </button>
            </form>
          )}
        </>
      )}
    </main>
  );
}
