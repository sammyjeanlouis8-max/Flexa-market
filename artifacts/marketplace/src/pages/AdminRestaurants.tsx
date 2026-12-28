import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { BadgeCheck, Ban, ChevronLeft, UtensilsCrossed } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { isAdminUser, isSuperAdminUser } from "@/lib/adminCountryAccess";
import ModulePublicationReviewCounters from "@/components/admin/ModulePublicationReviewCounters";
import AdminModuleModelsPanel from "@/components/admin/AdminModuleModelsPanel";

type PendingIdv = {
  id: number;
  restaurantId: number;
  legalName: string;
  countryOfResidence: string;
  documentType: string;
  status: string;
  restaurantName?: string;
  documentFrontUrl?: string;
  selfieUrl?: string;
};

type RestaurantRow = {
  id: number;
  name: string;
  city: string;
  country: string;
  status: string;
  identityStatus: string;
  suspensionReason?: string | null;
};

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/**
 * Super Admin Control — Flexa Restaurant identity + suspension tools.
 * Document URLs are short-lived authorized proxies (never public Wasabi links).
 */
export default function AdminRestaurants() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isSa = isSuperAdminUser(user as any);
  const canAdmin = isAdminUser(user as any);
  const [tab, setTab] = useState<"models" | "ops">("models");
  const [pending, setPending] = useState<PendingIdv[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [countryFilter, setCountryFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    if (!isSa) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (countryFilter !== "all") qs.set("country", countryFilter);
      if (categoryFilter !== "all") qs.set("businessType", categoryFilter);
      const [idvRes, listRes] = await Promise.all([
        fetch("/api/admin/restaurants/identity/pending", { headers: authHeaders() }),
        fetch(`/api/admin/restaurants?${qs.toString()}`, { headers: authHeaders() }),
      ]);
      if (!idvRes.ok || !listRes.ok) throw new Error("Failed to load restaurant admin data");
      const idvData = await idvRes.json();
      const listData = await listRes.json();
      setPending(idvData.submissions ?? idvData.pending ?? []);
      setRestaurants(listData.restaurants ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [isSa, q, statusFilter, countryFilter, categoryFilter]);

  useEffect(() => {
    if (canAdmin) void load();
  }, [canAdmin, load]);

  async function decide(idvId: number, decision: "verified" | "rejected", reason?: string) {
    setBusy(`idv-${idvId}`);
    try {
      const res = await fetch(`/api/admin/restaurants/identity/${idvId}/decide`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ decision, rejectionReason: reason }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Decision failed");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function suspend(id: number) {
    const reason = window.prompt("Suspension reason (required):")?.trim();
    if (!reason) return;
    setBusy(`suspend-${id}`);
    try {
      const res = await fetch(`/api/admin/restaurants/${id}/suspend`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Suspend failed");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function decideApplication(id: number, decision: string) {
    const note =
      decision === "rejected" || decision === "additional_info_required"
        ? window.prompt("Note for the owner (required):")?.trim()
        : undefined;
    if ((decision === "rejected" || decision === "additional_info_required") && !note) return;
    setBusy(`app-${id}-${decision}`);
    try {
      const res = await fetch(`/api/admin/restaurants/${id}/application`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ decision, note }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Application update failed");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  if (!canAdmin) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <p className="text-sm text-muted-foreground">Admin access required.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-4" data-testid="admin-restaurants-page">
      <Link href="/admin/more" className="inline-flex items-center gap-1 text-sm font-semibold text-[hsl(152,55%,28%)]">
        <ChevronLeft className="h-4 w-4" /> {t("adminNav.more", { defaultValue: "More" })}
      </Link>
      <div className="mt-3 flex items-center gap-2">
        <UtensilsCrossed className="h-6 w-6 text-[hsl(152,55%,28%)]" />
        <h1 className="text-2xl font-black tracking-tight">Flexa Restaurant</h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Identity verification review and restaurant suspension. Verified badge = identity only, not food-safety certification.
      </p>
      <ModulePublicationReviewCounters module="restaurant" />
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("models")}
          className={`rounded-full px-3 py-1.5 text-xs font-bold ${
            tab === "models"
              ? "bg-[hsl(152,55%,28%)] text-white"
              : "border border-[hsl(152,40%,80%)] bg-white text-[hsl(152,55%,22%)]"
          }`}
        >
          Models
        </button>
        {isSa ? (
          <button
            type="button"
            onClick={() => setTab("ops")}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${
              tab === "ops"
                ? "bg-[hsl(152,55%,28%)] text-white"
                : "border border-[hsl(152,40%,80%)] bg-white text-[hsl(152,55%,22%)]"
            }`}
          >
            Identity & apps
          </button>
        ) : null}
        {isSa ? (
          <Link
            href="/admin/restaurants/countries"
            className="rounded-full bg-[hsl(152,55%,28%)] px-3 py-1.5 text-xs font-bold text-white"
          >
            Country Availability
          </Link>
        ) : null}
      </div>
      <p className="mt-2 rounded-xl border border-[hsl(152,40%,80%)] bg-[hsl(152,45%,96%)] px-3 py-2 text-xs text-[hsl(152,55%,22%)]">
        Free launch: no commission. Documents are private — open via authorized short-lived links only. US/CA disabled by default; Haiti pending regulatory approval.
      </p>

      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      {tab === "models" ? (
        <div className="mt-4">
          <AdminModuleModelsPanel module="restaurant" itemLabel="dishes" />
        </div>
      ) : loading ? (
        <p className="mt-6 text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <h2 className="mt-6 flex items-center gap-2 text-sm font-black uppercase tracking-wide">
            <BadgeCheck className="h-4 w-4" /> Pending identity
          </h2>
          {pending.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No pending restaurant ID reviews.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {pending.map((p) => (
                <li key={p.id} className="rounded-2xl border border-border bg-card p-4">
                  <p className="font-bold">{p.restaurantName ?? `Restaurant #${p.restaurantId}`}</p>
                  <p className="text-sm text-muted-foreground">
                    {p.legalName} · {p.documentType} · {p.countryOfResidence}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {p.documentFrontUrl && (
                      <a href={p.documentFrontUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[hsl(152,55%,28%)]">
                        View document
                      </a>
                    )}
                    {p.selfieUrl && (
                      <a href={p.selfieUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[hsl(152,55%,28%)]">
                        View selfie
                      </a>
                    )}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={busy === `idv-${p.id}`}
                      onClick={() => decide(p.id, "verified")}
                      className="rounded-full bg-[hsl(152,55%,28%)] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy === `idv-${p.id}`}
                      onClick={() => {
                        const reason = window.prompt("Rejection reason:")?.trim();
                        if (reason) void decide(p.id, "rejected", reason);
                      }}
                      className="rounded-full border border-destructive/40 px-3 py-1.5 text-xs font-bold text-destructive"
                    >
                      Reject
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-8 flex items-center gap-2 text-sm font-black uppercase tracking-wide">
            <Ban className="h-4 w-4" /> All restaurants
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Super Admin list ignores customer country isolation and 40 km radius. Use Preview to see the customer view.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void load();
              }}
              placeholder="Search name / city / country"
              className="rounded-full border px-3 py-1.5 text-xs"
              data-testid="admin-restaurant-search"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-full border px-3 py-1.5 text-xs font-bold"
              data-testid="admin-restaurant-status"
            >
              <option value="all">All statuses</option>
              <option value="published">Published</option>
              <option value="under_review">In review</option>
              <option value="draft">Unpublished</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
              <option value="submitted">Submitted</option>
            </select>
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="rounded-full border px-3 py-1.5 text-xs font-bold"
              data-testid="admin-restaurant-country"
            >
              <option value="all">All countries</option>
              <option value="Haiti">Haiti</option>
              <option value="Dominican Republic">Dominican Republic</option>
              <option value="USA">USA</option>
              <option value="Canada">Canada</option>
              <option value="France">France</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-full border px-3 py-1.5 text-xs font-bold"
              data-testid="admin-restaurant-category"
            >
              <option value="all">All categories</option>
              <option value="traditional">Restaurant</option>
              <option value="home_kitchen">Home kitchen</option>
              <option value="food_truck">Food truck</option>
              <option value="bakery">Bakery</option>
              <option value="catering">Catering</option>
            </select>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-full bg-[hsl(152,55%,28%)] px-3 py-1.5 text-xs font-bold text-white"
            >
              Apply
            </button>
          </div>
          <ul className="mt-3 space-y-2">
            {restaurants.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{r.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.city}, {r.country} · {r.status} · ID: {r.identityStatus}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/restaurant/${r.id}?previewAsCustomer=1`}
                    className="rounded-full border px-3 py-1 text-xs font-bold"
                    data-testid={`admin-restaurant-preview-${r.id}`}
                  >
                    Preview
                  </Link>
                  {["submitted", "under_review", "additional_info_required", "draft"].includes(r.status) && (
                    <>
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => decideApplication(r.id, "under_review")}
                        className="rounded-full border px-3 py-1 text-xs font-bold"
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => decideApplication(r.id, "published")}
                        className="rounded-full bg-[hsl(152,55%,28%)] px-3 py-1 text-xs font-bold text-white"
                      >
                        Approve & publish
                      </button>
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => decideApplication(r.id, "additional_info_required")}
                        className="rounded-full border px-3 py-1 text-xs font-bold"
                      >
                        Need info
                      </button>
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => decideApplication(r.id, "rejected")}
                        className="rounded-full border border-destructive/40 px-3 py-1 text-xs font-bold text-destructive"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {r.status === "suspended" ? (
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => decideApplication(r.id, "under_review")}
                      className="rounded-full border px-3 py-1 text-xs font-bold"
                    >
                      Reactivate
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy === `suspend-${r.id}`}
                      onClick={() => suspend(r.id)}
                      className="shrink-0 rounded-full border px-3 py-1 text-xs font-bold"
                    >
                      Suspend
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
