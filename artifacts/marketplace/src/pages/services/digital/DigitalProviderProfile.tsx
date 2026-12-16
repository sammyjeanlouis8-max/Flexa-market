import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2, MessageCircle, Share2 } from "lucide-react";
import { useAuth } from "@/contexts/auth";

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
  starting_price_cents?: number;
  startingPriceCents?: number;
  starting_currency?: string;
  startingCurrency?: string;
  status?: string;
};

function authHeaders(token: string): HeadersInit {
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}

export default function DigitalProviderProfile() {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [, setLocation] = useLocation();
  const params = useParams<{ id: string }>();
  const routeKey = String(params.id || "").replace(/^@/, "");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [gigs, setGigs] = useState<Gig[]>([]);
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
      const gRes = await fetch(
        `/api/services/digital/listings?sellerId=${Number.isFinite(sellerId) ? sellerId : 0}&limit=24`,
        { headers },
      );
      const gData = await gRes.json().catch(() => ({}));
      const list = Array.isArray(gData.listings) ? gData.listings : [];
      setGigs(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
      setProfile(null);
      setGigs([]);
    } finally {
      setLoading(false);
    }
  }, [routeKey, token]);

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

  async function onShare() {
    const url = `${window.location.origin}/services/provider/${profile?.username ? `@${profile.username}` : routeKey}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: profile?.displayName || "Flexa Services", url });
      } else {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      /* ignore */
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">{error || "Not found"}</p>
        <Link href="/services" className="mt-3 inline-block text-sm font-semibold text-[hsl(152,45%,36%)]">
          ← Services
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-6" data-testid="digital-provider-profile">
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="h-36 bg-[hsl(152,30%,92%)]">
          {profile.coverPhotoUrl ? (
            <img src={profile.coverPhotoUrl} alt="" className="h-full w-full object-cover" />
          ) : null}
        </div>
        <div className="relative px-4 pb-4 pt-10">
          <div className="absolute -top-10 left-4 h-20 w-20 overflow-hidden rounded-full border-4 border-white bg-[hsl(152,30%,88%)]">
            {profile.avatarUrl ? (
              <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : null}
          </div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-black">{profile.displayName || "Provider"}</h1>
              {profile.username ? (
                <p className="text-sm text-muted-foreground">@{profile.username}</p>
              ) : null}
              {profile.headline ? <p className="mt-1 text-sm">{profile.headline}</p> : null}
              <p className="mt-2 text-xs text-muted-foreground">
                {[profile.sellerLevel, profile.locationPublic || profile.country]
                  .filter(Boolean)
                  .join(" · ")}
                {Number(profile.reviewCount) > 0
                  ? ` · ★ ${Number(profile.avgRating || 0).toFixed(1)} (${profile.reviewCount})`
                  : ""}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void onShare()}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border"
                aria-label="Share"
              >
                <Share2 className="h-4 w-4" />
              </button>
              {!isOwner ? (
                <button
                  type="button"
                  disabled={messaging}
                  onClick={() => void onMessage()}
                  className="inline-flex items-center gap-2 rounded-full bg-[hsl(152,45%,38%)] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                  data-testid="provider-message"
                >
                  <MessageCircle className="h-4 w-4" />
                  {t("services.message", { defaultValue: "Message" })}
                </button>
              ) : (
                <Link
                  href="/services/digital/sell"
                  className="rounded-full bg-[hsl(152,45%,38%)] px-4 py-2 text-sm font-bold text-white"
                >
                  {t("services.createGig", { defaultValue: "Create gig" })}
                </Link>
              )}
            </div>
          </div>
          {profile.bio ? (
            <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
              {profile.bio}
            </p>
          ) : null}
        </div>
      </div>

      <section className="mt-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">
            {t("services.gigs", { defaultValue: "Gigs" })}
          </h2>
          {isOwner ? (
            <Link href="/services/digital/orders" className="text-xs font-bold text-[hsl(152,45%,36%)]">
              {t("services.myDigitalOrders", { defaultValue: "Orders" })}
            </Link>
          ) : null}
        </div>
        {gigs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("services.noDigitalListings", { defaultValue: "No published gigs yet." })}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {gigs.map((g) => {
              const cover = g.coverImage || g.cover_image;
              const cents = Number(g.startingPriceCents ?? g.starting_price_cents ?? 0);
              const cur = g.startingCurrency || g.starting_currency || "USD";
              return (
                <div
                  key={g.id}
                  className="overflow-hidden rounded-xl border border-border bg-white"
                  data-testid={`provider-gig-${g.id}`}
                >
                  <Link href={`/services/digital/${g.id}`} className="block">
                    <div className="h-28 bg-[hsl(152,30%,94%)]">
                      {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : null}
                    </div>
                    <div className="p-3 pb-2">
                      <p className="text-sm font-bold line-clamp-2">{g.title}</p>
                      {cents > 0 ? (
                        <p className="mt-1 text-xs font-semibold text-[hsl(152,45%,36%)]">
                          {(cents / 100).toFixed(0)} {cur}
                        </p>
                      ) : null}
                    </div>
                  </Link>
                  {isOwner ? (
                    <div className="flex gap-2 px-3 pb-3">
                      <Link
                        href={`/services/digital/${g.id}`}
                        className="flex-1 rounded-full border border-border px-3 py-1.5 text-center text-xs font-bold text-[hsl(152,45%,36%)]"
                        data-testid={`provider-gig-edit-${g.id}`}
                      >
                        {t("common.edit", { defaultValue: "Edit" })}
                      </Link>
                      <button
                        type="button"
                        className="flex-1 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700"
                        data-testid={`provider-gig-delete-${g.id}`}
                        onClick={async () => {
                          if (!token) return;
                          if (!window.confirm(t("services.confirmDeleteGig", { defaultValue: "Delete this gig?" }))) {
                            return;
                          }
                          try {
                            const res = await fetch(`/api/services/digital/listings/${g.id}`, {
                              method: "PATCH",
                              headers: authHeaders(token),
                              body: JSON.stringify({ status: "deleted" }),
                            });
                            if (!res.ok) {
                              const data = await res.json().catch(() => ({}));
                              throw new Error(data.error || "Delete failed");
                            }
                            await load();
                          } catch (e) {
                            setError(e instanceof Error ? e.message : "Delete failed");
                          }
                        }}
                      >
                        {t("common.delete", { defaultValue: "Delete" })}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
