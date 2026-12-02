import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Camera, MapPin, Search, Star, BadgeCheck } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchAutopartsCategories,
  fetchAutopartsStores,
  type AutopartsCategory,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_HOME_CATEGORIES,
  AUTOPARTS_PRIMARY_CATEGORIES,
} from "@/lib/autopartsCategoriesCatalog";

function StoreCard({ store }: { store: AutopartsStore }) {
  const { t } = useTranslation();
  const locationLabel = [store.city, store.region || store.country].filter(Boolean).join(", ");
  const thumbs = (store.productThumbs ?? []).slice(0, 4);
  const hasRating = store.ratingCount > 0 && store.avgRating > 0;

  return (
    <article
      className="overflow-hidden rounded-2xl border border-[hsl(152,20%,88%)] bg-white shadow-sm"
      data-testid={`autoparts-store-${store.id}`}
    >
      <div className="flex gap-3 p-3">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[hsl(152,30%,94%)]">
          {store.logoUrl ? (
            <img src={store.logoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-lg font-black text-[hsl(152,45%,30%)]">
              {store.name.slice(0, 1).toUpperCase()}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1.5">
            <h3 className="truncate text-sm font-extrabold text-[hsl(152,20%,14%)]">{store.name}</h3>
            {store.identityVerifiedBadge && (
              <BadgeCheck className="h-4 w-4 shrink-0 text-[hsl(152,55%,35%)]" aria-label="Verified" />
            )}
          </div>
          {locationLabel && (
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">{locationLabel}</span>
            </p>
          )}
          {hasRating ? (
            <p className="mt-1 flex items-center gap-1 text-[12px] font-semibold text-[hsl(152,30%,28%)]">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              {store.avgRating.toFixed(1)}
              <span className="font-normal text-muted-foreground">({store.ratingCount})</span>
            </p>
          ) : null}
        </div>
      </div>
      {thumbs.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto px-3 pb-2">
          {thumbs.map((thumb) => (
            <div key={thumb.id} className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-muted">
              {thumb.imageUrl ? (
                <img src={thumb.imageUrl} alt="" className="h-full w-full object-cover" />
              ) : null}
            </div>
          ))}
        </div>
      )}
      <div className="border-t border-[hsl(152,20%,92%)] px-3 py-2.5">
        <Link
          href={`/autoparts/store/${store.id}`}
          className="inline-flex text-xs font-bold text-[hsl(152,45%,35%)]"
        >
          {t("autoparts.viewStore", { defaultValue: "Voir la boutique" })} →
        </Link>
      </div>
    </article>
  );
}

function HubBody() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [stores, setStores] = useState<AutopartsStore[]>([]);
  const [apiCategories, setApiCategories] = useState<AutopartsCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchAutopartsStores({
        country: user?.country || "Haiti",
        limit: 12,
      }).catch(() => ({ stores: [] as AutopartsStore[] })),
      fetchAutopartsCategories().catch(() => [] as AutopartsCategory[]),
    ])
      .then(([storeRes, cats]) => {
        if (cancelled) return;
        setStores(storeRes.stores.filter((s) => s.status === "approved" || !s.status || s.status === "active"));
        setApiCategories(cats);
        setError(null);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setStores([]);
        const raw = String(err?.message || "");
        if (/401|unauthorized/i.test(raw)) setError("auth");
        else if (/403|restricted|preview/i.test(raw)) setError("restricted");
        else setError("load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.country]);

  const searchHref = q.trim()
    ? `/autoparts/categories?q=${encodeURIComponent(q.trim())}`
    : "/autoparts/categories";

  const categoryTiles =
    apiCategories.length > 0
      ? apiCategories.slice(0, 8).map((c) => ({
          slug: c.slug,
          label: c.nameFr || c.nameEn,
          href: `/autoparts/categories?c=${encodeURIComponent(c.slug)}`,
          photo: c.imageUrl || AUTOPARTS_HOME_CATEGORIES[0]?.photo,
        }))
      : AUTOPARTS_HOME_CATEGORIES.map((c) => ({
          slug: c.slug,
          label: t(c.labelKey, { defaultValue: c.fallback }),
          href: c.href,
          photo: c.photo,
        }));

  return (
    <div className="space-y-6">
      <section
        className="relative overflow-hidden rounded-2xl bg-[#0A3D28] px-5 py-7 text-white shadow-[0_12px_32px_rgba(10,61,40,0.28)]"
        data-testid="autoparts-hero"
      >
        <span className="pointer-events-none absolute -right-8 -top-10 h-44 w-44 rounded-full bg-[#F97316] opacity-25" />
        <span className="pointer-events-none absolute -bottom-12 left-1/3 h-36 w-36 rounded-full bg-white/10" />
        <p className="text-[11px] font-bold uppercase tracking-wide text-white/75">
          {t("nav.flexaAutoparts", { defaultValue: "Autoparts" })}
        </p>
        <h2 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">
          {t("autoparts.heroTitle", { defaultValue: "Pièces auto près de chez vous" })}
        </h2>
        <p className="mt-2 max-w-md text-sm text-white/85">
          {t("autoparts.heroSubtitle", {
            defaultValue: "Boutiques vérifiées, Smart Scan, et demandes de pièces — en un seul endroit.",
          })}
        </p>
      </section>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          window.location.assign(searchHref);
        }}
      >
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 shadow-sm">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("autoparts.searchPlaceholder", {
              defaultValue: "Rechercher une pièce, OEM, marque…",
            })}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            data-testid="autoparts-search-input"
          />
          <Link
            href="/smart-scan"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[hsl(152,40%,94%)] text-[hsl(152,45%,30%)]"
            aria-label={t("autoparts.smartScan", { defaultValue: "Smart Scan" })}
            data-testid="autoparts-search-camera"
          >
            <Camera className="h-4 w-4" />
          </Link>
        </label>
        <Link
          href={searchHref}
          className="inline-flex items-center rounded-xl bg-[hsl(152,45%,32%)] px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("buttons.search", { defaultValue: "Search" })}
        </Link>
      </form>

      <Link
        href="/autoparts/register"
        className="flex items-center justify-between gap-3 rounded-2xl border border-[hsl(152,30%,82%)] bg-gradient-to-r from-[hsl(152,40%,96%)] to-white px-4 py-3.5 shadow-sm"
        data-testid="autoparts-register-cta"
      >
        <span>
          <span className="block text-sm font-extrabold text-[hsl(152,30%,18%)]">
            {t("autoparts.registerCta", { defaultValue: "Register your Autoparts store" })}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t("autoparts.registerHint", {
              defaultValue: "Vendez pièces et accessoires aux conducteurs Flexa.",
            })}
          </span>
        </span>
        <span className="rounded-full bg-[#F97316] px-3 py-1 text-[11px] font-bold text-white">
          {t("autoparts.register", { defaultValue: "S'inscrire" })}
        </span>
      </Link>

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-2">
          <h2 className="text-base font-extrabold tracking-tight text-[hsl(152,20%,14%)]">
            {t("autoparts.categoriesTitle", { defaultValue: "Catégories" })}
          </h2>
          <Link href="/autoparts/categories" className="text-xs font-semibold text-[#F97316]">
            {t("autoparts.seeAllCount", {
              defaultValue: "Voir tout ({{count}})",
              count: apiCategories.length || AUTOPARTS_PRIMARY_CATEGORIES.length,
            })}
          </Link>
        </div>
        <div className="flex gap-2.5 overflow-x-auto pb-1">
          {categoryTiles.map((tile) => (
            <Link
              key={tile.slug}
              href={tile.href}
              className="w-[5.5rem] shrink-0 text-center"
              data-testid={`autoparts-cat-${tile.slug}`}
            >
              <div className="mx-auto h-16 w-16 overflow-hidden rounded-2xl bg-[hsl(152,25%,92%)]">
                {tile.photo ? (
                  <img src={tile.photo} alt="" className="h-full w-full object-cover" />
                ) : null}
              </div>
              <p className="mt-1.5 truncate text-[11px] font-semibold text-[hsl(152,20%,20%)]">
                {tile.label}
              </p>
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-2">
          <h2 className="text-base font-extrabold tracking-tight text-[hsl(152,20%,14%)]">
            {t("autoparts.storesDirectory", { defaultValue: "Boutiques Autoparts" })}
          </h2>
          <Link href="/autoparts/stores" className="text-xs font-semibold text-[hsl(152,45%,40%)]">
            {t("autoparts.seeAll", { defaultValue: "Voir tout" })}
          </Link>
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error === "auth" ? (
          <AutopartsEmpty
            title={t("autoparts.authRequired", { defaultValue: "Sign in required" })}
            body={t("autoparts.authRequiredBody", { defaultValue: "Connectez-vous pour continuer." })}
            action={
              <Link href="/auth/login" className="text-sm font-bold text-[hsl(152,45%,35%)]">
                {t("auth.login", { defaultValue: "Login" })}
              </Link>
            }
          />
        ) : error ? (
          <AutopartsEmpty
            title={t("autoparts.loadError", { defaultValue: "Could not load stores" })}
            body={t("autoparts.loadErrorBody", {
              defaultValue: "Les boutiques apparaîtront ici dès que l'API est disponible.",
            })}
          />
        ) : stores.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.emptyStoresTitle", { defaultValue: "Aucune boutique pour le moment" })}
            body={t("autoparts.emptyStoresBody", {
              defaultValue: "Les boutiques Autoparts approuvées apparaîtront ici.",
            })}
            action={
              <Link
                href="/autoparts/register"
                className="rounded-full bg-[hsl(152,45%,32%)] px-4 py-2 text-xs font-bold text-white"
              >
                {t("autoparts.registerCta", { defaultValue: "Register your Autoparts store" })}
              </Link>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {stores.map((store) => (
              <StoreCard key={store.id} store={store} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function FlexaAutoparts() {
  return (
    <AutopartsPageGate>
      <AutopartsShell>
        <HubBody />
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
