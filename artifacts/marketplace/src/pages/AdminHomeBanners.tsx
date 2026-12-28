/**
 * Super Admin — Market homepage hero banner management.
 */
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type BannerRow = {
  id: number;
  source: string;
  image_url: string;
  title: string;
  subtitle?: string;
  description?: string;
  button_label?: string;
  target_url?: string;
  country_code: string;
  enabled: boolean;
  sort_order?: number;
  starts_at?: string | null;
  expires_at?: string | null;
  selection_mode?: string;
};

export default function AdminHomeBanners() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const isSuper = Boolean(user?.isSuperAdmin || user?.role === "superadmin");
  const [countryFilter, setCountryFilter] = useState("Haiti");
  const [draft, setDraft] = useState({
    title: "",
    subtitle: "",
    description: "",
    imageUrl: "",
    targetUrl: "/search",
    buttonLabel: "Shop Now",
    countryCode: "Haiti",
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-home-banners", countryFilter],
    enabled: isSuper,
    queryFn: async () =>
      apiFetch<{ banners: BannerRow[] }>(
        `/api/admin/home-banners?country=${encodeURIComponent(countryFilter)}`,
      ),
  });

  const banners = useMemo(() => data?.banners ?? [], [data]);

  const createMut = useMutation({
    mutationFn: async () =>
      apiFetch("/api/admin/home-banners", {
        method: "POST",
        body: JSON.stringify(draft),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-home-banners"] });
      setDraft((d) => ({ ...d, title: "", subtitle: "", description: "", imageUrl: "" }));
    },
  });

  const patchMut = useMutation({
    mutationFn: async (payload: { id: number; enabled?: boolean; sortOrder?: number }) =>
      apiFetch(`/api/admin/home-banners/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-home-banners"] }),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: number) =>
      apiFetch(`/api/admin/home-banners/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-home-banners"] }),
  });

  if (!isSuper) {
    return (
      <div className="mx-auto max-w-lg p-6 text-sm text-muted-foreground">
        {t("admin.superAdminOnly", { defaultValue: "Super Admin only." })}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 pb-24" data-testid="admin-home-banners">
      <div className="flex items-center gap-3">
        <Link href="/admin" className="inline-flex h-8 w-8 items-center justify-center rounded-md border">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-lg font-extrabold">
            {t("adminNav.homeBanners", { defaultValue: "Homepage Banners" })}
          </h1>
          <p className="text-xs text-muted-foreground">
            Official Flexa Market hero slides — country-scoped, schedulable, Super Admin only.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-white p-3">
        <label className="text-xs font-semibold">
          Country
          <Input
            className="mt-1 h-8 w-40"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          className="h-8"
          onClick={() => qc.invalidateQueries({ queryKey: ["admin-home-banners"] })}
        >
          <RefreshCw className="mr-1 h-3.5 w-3.5" /> Refresh
        </Button>
        <Link href="/" className="h-8 text-xs font-semibold text-[hsl(152,45%,32%)] underline">
          Preview homepage
        </Link>
      </div>

      <section className="rounded-lg border bg-white p-3 space-y-2">
        <h2 className="text-sm font-bold flex items-center gap-1">
          <Plus className="h-4 w-4" /> Upload / create official banner
        </h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["title", "Title"],
              ["subtitle", "Subtitle"],
              ["imageUrl", "Image URL (Wasabi /objects/…)"],
              ["targetUrl", "Target URL"],
              ["buttonLabel", "Button label"],
              ["countryCode", "Country"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="text-xs font-semibold">
              {label}
              <Input
                className="mt-1 h-8"
                value={(draft as any)[key]}
                onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
              />
            </label>
          ))}
          <label className="text-xs font-semibold sm:col-span-2">
            Description
            <Input
              className="mt-1 h-8"
              value={draft.description}
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
            />
          </label>
        </div>
        <Button
          type="button"
          className="h-8"
          disabled={createMut.isPending || !draft.title || !draft.imageUrl}
          onClick={() => createMut.mutate()}
        >
          <Save className="mr-1 h-3.5 w-3.5" /> Save banner
        </Button>
        {createMut.isError && (
          <p className="text-xs text-red-600">{(createMut.error as Error).message}</p>
        )}
      </section>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : error ? (
        <p className="text-sm text-red-600">Could not load banners (table may still be migrating).</p>
      ) : banners.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No DB banners for {countryFilter}. Homepage still shows approved official fallbacks.
        </p>
      ) : (
        <ul className="space-y-2">
          {banners.map((b) => (
            <li key={b.id} className="flex gap-3 rounded-lg border bg-white p-3">
              <img
                src={b.image_url}
                alt=""
                className="h-16 w-28 rounded object-cover bg-muted"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.opacity = "0.3";
                }}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{b.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {b.country_code} · sort {b.sort_order ?? "—"} · {b.enabled ? "enabled" : "disabled"}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">{b.target_url}</p>
              </div>
              <div className="flex flex-col gap-1">
                <Button
                  type="button"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() =>
                    patchMut.mutate({ id: b.id, enabled: !b.enabled })
                  }
                >
                  {b.enabled ? "Disable" : "Enable"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-7 text-xs text-red-600"
                  onClick={() => deleteMut.mutate(b.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
