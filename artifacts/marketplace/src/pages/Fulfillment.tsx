import { useMemo, useReducer, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Store, PackageCheck, RefreshCw } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { getCurrentSessionToken } from "@/lib/sessionToken";
import {
  controller,
  label,
  parseCart,
} from "../../../../lib/finance/fulfillment";

export default function Fulfillment() {
  const { user } = useAuth(),
    { i18n } = useTranslation(),
    lang = i18n.language || "en";
  const [, update] = useReducer((x) => x + 1, 0);
  const params = new URLSearchParams(window.location.search),
    lines = params.get("lines") || "";
  const admin =
    !!user &&
    (user.role === "admin" || user.role === "superadmin" || user.isSuperAdmin);
  const mode = lines
    ? "checkout"
    : params.get("view") === "admin" && admin
      ? "admin"
      : params.get("view") === "settings"
        ? "settings"
        : "orders";
  const t = (name: string) => label(lang, name);
  const state = useMemo(
    () =>
      controller(
        mode,
        parseCart(lines),
        lang,
        (path, method = "GET", body) =>
          apiFetch("/api/fulfillment" + path, {
            method,
            body: JSON.stringify(body),
          }),
        (url) => window.location.assign(url),
        update,
        !!user?.isSuperAdmin || user?.role === "superadmin",
      ),
    [mode, lines, lang, user?.id, user?.role, user?.isSuperAdmin],
  );
  useEffect(() => {
    if (user) void state.refresh();
  }, [state, !!user]);
  if (!user)
    return (
      <p role="alert" className="p-8">
        {t("unavailable")}
      </p>
    );
  return (
    <main className="max-w-5xl mx-auto p-4 md:p-8 space-y-5">
      <header className="flex justify-between items-center rounded-3xl p-6 text-white bg-gradient-to-br from-emerald-950 to-green-700">
        <div>
          <p className="flex gap-2 text-sm font-semibold">
            <Store size={18} /> Flexa Market
          </p>
          <h1 className="text-2xl font-bold mt-2">{t(mode)}</h1>
        </div>
        <button
          type="button"
          aria-label={t("reload")}
          className="p-3"
          disabled={state.loading}
          onClick={state.refresh}
        >
          <RefreshCw />
        </button>
      </header>
      <nav className="flex flex-wrap gap-2">
        {["orders", "settings", ...(admin ? ["admin"] : [])].map((m) => (
          <a
            key={m}
            href={"/fulfillment?view=" + m}
            aria-current={mode === m ? "page" : undefined}
            className={
              "px-4 py-3 rounded-xl font-semibold text-sm " +
              (m === mode
                ? "bg-green-800 text-white"
                : "bg-emerald-50 text-emerald-950")
            }
          >
            {t(m)}
          </a>
        ))}
      </nav>
      <div
        aria-live="polite"
        className="sticky top-2 z-10 bg-background font-semibold"
      >
        {state.loading ? t("loading") : state.notice}
      </div>
      {state.error && (
        <p role="alert" className="text-red-700">
          {state.error}
        </p>
      )}
      <div className="grid gap-4 items-start grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))]">
        {state.sections().map((s) => (
          <section
            key={s.key}
            className="min-w-0 rounded-2xl border bg-card p-5 shadow-sm space-y-3 break-words"
          >
            <h2 className="flex gap-2 font-bold text-lg">
              <PackageCheck className="text-green-700 shrink-0" />
              {s.title}
            </h2>
            <fieldset disabled={state.loading} className="space-y-3 min-w-0">
              {s.fields.map((f) =>
                f.kind === "text" ? (
                  <p className="text-sm leading-relaxed" key={f.key}>
                    {f.label}
                  </p>
                ) : f.kind === "input" ? (
                  <label key={f.key} className="block font-medium text-sm">
                    {f.label}
                    <input
                      className="mt-1 block w-full rounded-lg bg-background p-3 border"
                      value={String(f.value)}
                      onChange={(e) => f.set?.(e.target.value)}
                    />
                  </label>
                ) : f.kind === "switch" ? (
                  <label key={f.key} className="flex gap-3 py-3">
                    <input
                      type="checkbox"
                      className="accent-green-700 w-5 shrink-0"
                      checked={!!f.value}
                      onChange={(e) => f.set?.(e.target.checked)}
                    />
                    {f.label}
                  </label>
                ) : f.kind === "photo" ? (
                  <label key={f.key} className="block">
                    {f.label}
                    <input
                      type="file"
                      accept="image/jpeg"
                      capture="environment"
                      className="block max-w-full"
                      onChange={(e) => {
                        const photo = e.target.files?.[0];
                        if (!photo) return;
                        void state.run(async () => {
                          const form = new FormData();
                          form.append("photo", photo);
                          form.append("confirmed", "true");
                          form.append("version", String(f.upload!.version));
                          const r = await fetch(
                            "/api/fulfillment/" + f.upload!.id + "/photo",
                            {
                              method: "POST",
                              headers: {
                                Authorization:
                                  "Bearer " + getCurrentSessionToken(),
                              },
                              body: form,
                            },
                          );
                          if (!r.ok) throw Error();
                          window.location.reload();
                        });
                      }}
                    />
                  </label>
                ) : (
                  <button
                    type="button"
                    key={f.key}
                    aria-pressed={f.kind === "choice" ? !!f.value : undefined}
                    onClick={f.press}
                    className={
                      "block w-full rounded-xl px-4 py-3 font-semibold " +
                      (f.kind === "choice" && !f.value
                        ? "border bg-background"
                        : "bg-green-800 text-white")
                    }
                  >
                    {f.label}
                  </button>
                ),
              )}
            </fieldset>
          </section>
        ))}
      </div>
    </main>
  );
}
