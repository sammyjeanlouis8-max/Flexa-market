import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
const copy = {
  ht: [
    "Plan pou vandè",
    "Kliyan yo toujou gratis. Boost vann apa.",
    "mwa",
    "pwodwi aktif sou Flexa Market",
    "Tout 5 modil pwofesyonèl yo",
    "Flexa Market sèlman",
    "Plan aktyèl",
    "Chwazi",
    "Jere abònman",
    "Konekte",
    "Eseye ankò",
    "N ap verifye peman an. Ou ka retounen pita.",
    "Renouvèlman otomatik chak mwa. Ou ka anile nan pòtay Stripe la.",
    "Pwodwi aktif",
    "Nou pa ka fini demann lan.",
    "Ou depase limit annons Market — chwazi sa w kenbe nan Jere abònman / annons kache.",
  ],
  en: [
    "Seller plans",
    "Customers always use Flexa for free. Boost costs extra.",
    "month",
    "active Market listings",
    "All 5 professional modules",
    "Market only",
    "Current plan",
    "Choose",
    "Manage subscription",
    "Sign in",
    "Retry",
    "Payment verification pending. Check again later.",
    "Renews monthly. Cancel in the Stripe portal.",
    "Active listings",
    "Unable to complete request.",
    "Over your Market listing limit — choose which listings to keep in Manage subscription / hidden listings.",
  ],
  fr: [
    "Forfaits vendeurs",
    "Accès client gratuit. Boost vendu séparément.",
    "mois",
    "annonces actives sur Market",
    "Les 5 modules professionnels",
    "Market uniquement",
    "Forfait actuel",
    "Choisir",
    "Gérer mon abonnement",
    "Connexion",
    "Réessayer",
    "Paiement en cours de vérification. Revenez plus tard.",
    "Renouvellement mensuel automatique. Résiliation via Stripe.",
    "Annonces actives",
    "Impossible de terminer la demande.",
    "Limite d'annonces Market dépassée — choisissez lesquelles garder via Gérer / annonces masquées.",
  ],
  es: [
    "Planes para vendedores",
    "Acceso gratis para clientes. Boost se paga aparte.",
    "mes",
    "anuncios activos en Market",
    "Los 5 módulos profesionales",
    "Solo Market",
    "Plan actual",
    "Elegir",
    "Gestionar suscripción",
    "Iniciar sesión",
    "Reintentar",
    "Pago en verificación. Vuelve más tarde.",
    "Renovación mensual automática. Cancela en Stripe.",
    "Anuncios activos",
    "No se pudo completar la solicitud.",
    "Superaste el límite de anuncios Market — elige cuáles conservar en Gestionar / anuncios ocultos.",
  ],
};
type State = {
  current: string;
  used: number;
  catalog: Array<{
    id: string;
    name: string;
    cents: number;
    limit: number;
    modules: boolean;
  }>;
};
export default function WebSellerPlans() {
  const { token } = useAuth();
  const { i18n } = useTranslation();
  const t = copy[i18n.language.split("-")[0] as keyof typeof copy] ?? copy.en;
  const [data, set] = useState<State>();
  const [error, fail] = useState(false);
  const [busy, wait] = useState(false);
  const [attempt, retry] = useState(0);
  const confirming = new URLSearchParams(location.search).has("confirm");
  useEffect(() => {
    set(undefined);
    fail(false);
    if (!token) return;
    const controller = new AbortController();
    let timer: number;
    async function load(n: number) {
      try {
        const r = await fetch("/api/subscription/web", {
          headers: { Authorization: "Bearer " + token },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(12000),
          ]),
          cache: "no-store",
        });
        if (!r.ok) throw Error();
        const json: State = await r.json();
        if (controller.signal.aborted) return;
        set(json);
        if (confirming && json.current === "free" && n < 10)
          timer = window.setTimeout(() => load(n + 1), 2500);
      } catch {
        if (!controller.signal.aborted) fail(true);
      }
    }
    void load(0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [token, attempt, confirming]);
  async function start(plan?: string) {
    if (busy) return;
    wait(true);
    fail(false);
    try {
      const r = await fetch(
        "/api/subscription/" + (plan ? "web/checkout" : "portal"),
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ plan }),
          signal: AbortSignal.timeout(20000),
        },
      );
      if (!r.ok) throw Error();
      const url = new URL((await r.json()).url);
      if (
        !["https://checkout.stripe.com", "https://billing.stripe.com"].includes(
          url.origin,
        )
      )
        throw Error();
      location.assign(url.href);
    } catch {
      fail(true);
      wait(false);
    }
  }
  const btn =
    "rounded-xl bg-emerald-800 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50";
  const pending = confirming && data?.current === "free";
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold">{t[0]}</h1>
      <p className="mt-2 mb-6">{t[1]}</p>
      {!token ? (
        <a className={btn} href="/auth/login">
          {t[9]}
        </a>
      ) : !data && !error ? (
        <progress />
      ) : null}
      {error && (
        <div role="alert">
          {t[14]}{" "}
          <button className={btn} onClick={() => retry(attempt + 1)}>
            {t[10]}
          </button>
        </div>
      )}
      {pending && (
        <p role="status">
          {t[11]} <a href="/subscription">{t[10]}</a>
        </p>
      )}
      {data && token && (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <span>
              {t[13]} · {data.used}
            </span>
            {data.current !== "free" && (
              <button disabled={busy} className={btn} onClick={() => start()}>
                {t[8]}
              </button>
            )}
          </div>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.catalog.map((p) => (
              <article
                key={p.id}
                className={
                  "flex flex-col gap-4 rounded-2xl border p-5 " +
                  (p.id === data.current
                    ? "border-emerald-600 ring-1 ring-emerald-600"
                    : "border-slate-300")
                }
              >
                <h2 className="text-xl font-semibold">{p.name}</h2>
                <div>
                  <strong className="text-3xl">
                    ${(p.cents / 100).toFixed(2)}
                  </strong>{" "}
                  USD / {t[2]}
                </div>
                <p>
                  <b>{p.limit}</b> {t[3]}
                </p>
                <p>{p.modules ? t[4] : t[5]}</p>
                {p.modules && (
                  <small>
                    Restaurant · Séduire Beauty · Wholesale · Services · Auto
                    Parts
                  </small>
                )}
                <div className="mt-auto">
                  {p.id === data.current ? (
                    <strong>{t[6]}</strong>
                  ) : p.cents > 0 && data.current === "free" && !pending ? (
                    <button
                      className={btn}
                      disabled={busy}
                      onClick={() => start(p.id)}
                    >
                      {t[7]} {p.name}
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </section>
          <p className="mt-6 text-sm">{t[12]}</p>
          {data.used > (data.catalog.find((p) => p.id === data.current)?.limit ?? data.used) ? (
            <p className="mt-3 text-sm text-amber-700" role="status">
              {t[15]}
            </p>
          ) : null}
        </>
      )}
    </main>
  );
}
