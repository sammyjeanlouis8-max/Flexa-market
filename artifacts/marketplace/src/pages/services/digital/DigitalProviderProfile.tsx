import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2, MessageCircle, Pencil } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { DigitalMarketShell } from "@/components/services/DigitalMarketShell";
import { formatMarketPrice } from "@/components/services/digitalMarketUi";

type Profile = {
  userId: number;
  displayName?: string;
  username?: string | null;
  headline?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  coverPhotoUrl?: string | null;
  sellerLevel?: string | null;
  avgRating?: number;
  reviewCount?: number;
  locationPublic?: string | null;
  country?: string | null;
  isOwner?: boolean;
};

type Gig = {
  id: number;
  title: string;
  coverImage?: string | null;
  cover_image?: string | null;
  gallery?: string[] | null;
  starting_price_cents?: number;
  startingPriceCents?: number;
  starting_currency?: string;
  startingCurrency?: string;
  status?: string;
};

type PortfolioItem = {
  id: number;
  title?: string;
  images?: string[] | null;
};

function authHeaders(token: string): HeadersInit {
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}

export default function DigitalProviderProfile() {
  const { t, i18n } = useTranslation();
  const { token, user } = useAuth();
  const [, setLocation] = useLocation();
  const params = useParams<{ id: string }>();
  const routeKey = String(params.id || "").replace(/^@/, "");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [gigs, setGigs] = useState<Gig[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [tab, setTab] = useState<"services" | "about" | "reviews" | "portfolio">("services");
  const [loading, setLoading] = useState(true);
  const [messaging, setMessaging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const pRes = await fetch(`/api/services/digital/profiles/${encodeURIComponent(routeKey)}`, {
        headers,
      });
      const pData = await pRes.json().catch(() => ({}));
      if (!pRes.ok) throw new Error(pData.error || "Provider not found");
      const nextProfile = (pData.profile || pData) as Profile;
      setProfile(nextProfile);
      const sellerId = Number(nextProfile.userId);
      const mine = !!nextProfile.isOwner || sellerId === Number(user?.id);
      const gRes = await fetch(
        mine
          ? "/api/services/digital/listings?mine=1&limit=40"
          : `/api/services/digital/listings?sellerId=${Number.isFinite(sellerId) ? sellerId : 0}&limit=24`,
        { headers },
      );
      const gData = await gRes.json().catch(() => ({}));
      setGigs(Array.isArray(gData.listings) ? gData.listings : []);
      const portRes = await fetch(`/api/services/digital/profiles/${sellerId}/portfolio`, { headers });
      const portData = await portRes.json().catch(() => ({}));
      setPortfolio(Array.isArray(portData.projects) ? portData.projects : Array.isArray(portData) ? portData : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
      setProfile(null);
      setGigs([]);
    } finally {
      setLoading(false);
    }
  }, [routeKey, token, user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const providerId = Number(profile?.userId);
  const isOwner = useMemo(
    () => !!profile?.isOwner || (Number.isFinite(providerId) && providerId === Number(user?.id)),
    [profile?.isOwner, providerId, user?.id],
  );

  async function onMessage() {
    if (!token) {
      setLocation(`/auth/login?next=/services/provider/${routeKey}`);
      return;
    }
    if (!Number.isFinite(providerId) || providerId <= 0 || isOwner) return;
    setMessaging(true);
    setError(null);
    try {
      const listingId = gigs[0]?.id;
      const res = await fetch("/api/services/digital/conversations", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({
          sellerId: providerId,
          listingId: listingId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not start chat");
      setLocation(`/messages/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start chat");
    } finally {
      setMessaging(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (error && !profile) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">{error || "Not found"}</p>
        <Link href="/services" className="mt-3 inline-block text-sm font-semibold text-[#008F5B]">
          ← Services
        </Link>
      </div>
    );
  }

  if (!profile) return null;

  const tabs = [
    ["services", t("services.tabServices", { defaultValue: "Services" })],
    ["about", t("services.about", { defaultValue: "À propos" })],
    ["reviews", t("services.reviews", { defaultValue: "Avis" })],
    ["portfolio", t("services.portfolio", { defaultValue: "Portfolio" })],
  ] as const;

  return (
    <DigitalMarketShell title={profile.displayName || "Flexa Services"}>
      <div data-testid="digital-provider-profile">
        <div className="relative mb-10 h-28 rounded-2xl bg-[#E7F6EF]">
          {profile.coverPhotoUrl ? (
            <img src={profile.coverPhotoUrl} alt="" className="h-full w-full rounded-2xl object-cover" />
          ) : null}
          <div className="absolute -bottom-8 left-3 h-20 w-20 overflow-hidden rounded-full border-4 border-white bg-white shadow-sm">
            {profile.avatarUrl ? (
              <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : null}
          </div>
        </div>

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-[28px] font-black leading-none">{profile.displayName || "Provider"}</h1>
            {profile.username ? <p className="mt-1 text-sm text-slate-500">@{profile.username}</p> : null}
          </div>
          {isOwner ? (
            <Link
              href="/services/center"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#008F5B] px-3 py-2 text-sm font-bold text-[#008F5B]"
            >
              <Pencil className="h-4 w-4" />
              {t("services.editProfile", { defaultValue: "Modifier le profil" })}
            </Link>
          ) : (
            <button
              type="button"
              disabled={messaging}
              onClick={() => void onMessage()}
              className="inline-flex items-center gap-2 rounded-full bg-[#008F5B] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              data-testid="provider-message"
            >
              <MessageCircle className="h-4 w-4" />
              {t("services.contactCta", { defaultValue: "Contacter" })}
            </button>
          )}
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
                tab === key ? "bg-[#008F5B] text-white" : "border border-slate-200 bg-white text-slate-700"
              }`}
              data-testid={`provider-tab-${key}`}
            >
              {label}
            </button>
          ))}
        </div>

        {error ? <p className="mt-3 text-sm font-semibold text-red-700">{error}</p> : null}

        {tab === "services" ? (
          <section className="mt-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xl font-black">
                {isOwner
                  ? t("services.navMyServices", { defaultValue: "Mes services" })
                  : t("services.tabServices", { defaultValue: "Services" })}
              </h2>
              {isOwner ? (
                <Link href="/services/digital/sell" className="rounded-full bg-[#008F5B] px-3 py-1.5 text-sm font-bold text-white">
                  + {t("services.createShort", { defaultValue: "Créer" })}
                </Link>
              ) : null}
            </div>
            {gigs.length === 0 ? (
              <p className="text-sm text-slate-500">{t("services.noDigitalListings", { defaultValue: "No published gigs yet." })}</p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {gigs.map((gig) => {
                  const cover = gig.coverImage || gig.cover_image || gig.gallery?.[0] || null;
                  const price = formatMarketPrice(
                    gig.startingPriceCents ?? gig.starting_price_cents,
                    gig.startingCurrency || gig.starting_currency,
                    i18n.language,
                  );
                  return (
                    <article key={gig.id} className="overflow-hidden rounded-2xl bg-white shadow-sm" data-testid={`provider-gig-${gig.id}`}>
                      <Link href={`/services/digital/${gig.id}`} className="block">
                        <div className="aspect-[4/3] bg-[#E7F6EF]">
                          {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : null}
                        </div>
                        <div className="px-3 pt-2">
                          <p className="line-clamp-2 text-sm font-extrabold">{gig.title}</p>
                          {price ? (
                            <p className="mt-1 text-xs font-semibold text-slate-500">
                              {t("services.startingFromShort", { defaultValue: "À partir de" })}
                              <span className="mt-0.5 block text-base font-black text-[#008F5B]">{price}</span>
                            </p>
                          ) : null}
                        </div>
                      </Link>
                      {isOwner ? (
                        <div className="p-3 pt-2">
                          <Link
                            href={`/services/digital/sell?id=${gig.id}`}
                            className="flex min-h-10 items-center justify-center gap-1 rounded-full border border-[#008F5B] text-sm font-bold text-[#008F5B]"
                            data-testid={`provider-gig-edit-${gig.id}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            {t("services.editService", { defaultValue: "Modifier" })}
                          </Link>
                        </div>
                      ) : (
                        <div className="h-3" />
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}

        {tab === "about" ? (
          <section className="mt-5 rounded-2xl bg-white p-4 shadow-sm">
            <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">
              {profile.bio || profile.headline || t("services.noDescription", { defaultValue: "Aucune description pour le moment." })}
            </p>
          </section>
        ) : null}

        {tab === "reviews" ? (
          <section className="mt-5 rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-sm font-bold">
              {Number(profile.reviewCount) > 0
                ? `★ ${Number(profile.avgRating || 0).toFixed(1)} (${profile.reviewCount})`
                : t("services.noReviews", { defaultValue: "Pas encore d'avis" })}
            </p>
          </section>
        ) : null}

        {tab === "portfolio" ? (
          <section className="mt-5 grid grid-cols-2 gap-3">
            {portfolio.length === 0 ? (
              <p className="text-sm text-slate-500">{t("services.noPortfolio", { defaultValue: "Aucun portfolio pour le moment." })}</p>
            ) : (
              portfolio.map((item) => (
                <article key={item.id} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                  {item.images?.[0] ? <img src={item.images[0]} alt="" className="aspect-[4/3] w-full object-cover" /> : null}
                  <p className="p-3 text-sm font-bold">{item.title}</p>
                </article>
              ))
            )}
          </section>
        ) : null}
      </div>
    </DigitalMarketShell>
  );
}
