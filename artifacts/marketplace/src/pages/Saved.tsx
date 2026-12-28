import { useEffect, useMemo, useState } from "react";
import { useLocation, Link } from "wouter";
import { Heart, ShoppingBag } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useGetFavorites, getGetFavoritesQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@/contexts/auth";
import ListingCard from "@/components/ListingCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";

type FilterKey = "all" | "available" | "unavailable";

function listingUnavailable(l: { status?: string | null }) {
  return Boolean(l.status && l.status !== "available" && l.status !== "active");
}

export default function Saved() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const { t } = useTranslation();
  const { data: favorites, isLoading } = useGetFavorites({
    query: { enabled: !!user, queryKey: getGetFavoritesQueryKey() },
  });
  const [filter, setFilter] = useState<FilterKey>("all");

  useEffect(() => {
    if (!isLoading && !user) setLocation("/auth/login");
  }, [user, isLoading, setLocation]);

  const list = (favorites as any[]) ?? [];

  const counts = useMemo(
  () => ({
      all: list.length,
      available: list.filter((l) => !listingUnavailable(l)).length,
      unavailable: list.filter((l) => listingUnavailable(l)).length,
    }),
    [list],
  );

  const visible = useMemo(() => {
    if (filter === "available") return list.filter((l) => !listingUnavailable(l));
    if (filter === "unavailable") return list.filter((l) => listingUnavailable(l));
    return list;
  }, [list, filter]);

  const chips: { key: FilterKey; label: string }[] = [
    { key: "all", label: t("cart.filterAll", { count: counts.all, defaultValue: `All (${counts.all})` }) },
    {
      key: "available",
      label: t("saved.filterAvailable", { count: counts.available, defaultValue: `Available (${counts.available})` }),
    },
    {
      key: "unavailable",
      label: t("saved.filterUnavailable", { count: counts.unavailable, defaultValue: `Unavailable (${counts.unavailable})` }),
    },
  ];

  return (
    <div className="w-full min-h-screen pb-24" style={{ background: "#f8fafc" }}>
      <div
        className="px-4 sm:px-5 pt-5 pb-6 rounded-b-2xl"
        style={{ background: `linear-gradient(135deg, ${FOREST} 0%, ${FOREST_DARK} 100%)` }}
      >
        <p className="text-[10px] font-black uppercase tracking-wider text-white/70 mb-1">
          {t("saved.title")}
        </p>
        <h1 className="text-xl sm:text-2xl font-extrabold text-white">{t("saved.title")}</h1>
        <p className="text-sm text-white/85 mt-1 max-w-md">{t("saved.heartHint")}</p>
      </div>

      <div className="px-3 sm:px-4 -mt-3">
        {isLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 mt-4">
            {[...Array(10)].map((_, i) => (
              <Skeleton key={i} className="aspect-square rounded-2xl" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <div
            className="text-center py-14 px-6 rounded-2xl border mt-4"
            style={{ background: "#fff", borderColor: "#e2e8f0" }}
          >
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4"
              style={{ background: "#ECFDF5", border: "1px solid #A7F3D0" }}
            >
              <Heart className="h-7 w-7" style={{ color: FOREST }} />
            </div>
            <p className="font-extrabold text-lg text-gray-900">{t("saved.noItems")}</p>
            <p className="text-sm text-muted-foreground mt-2 mb-6 max-w-sm mx-auto">{t("saved.heartHint")}</p>
            <Button
              asChild
              className="rounded-2xl font-bold h-11 px-6"
              style={{ background: FOREST }}
            >
              <Link href="/search">
                <ShoppingBag className="h-4 w-4 mr-2 inline" />
                {t("saved.browse", "Browse listings")}
              </Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 py-3">
              {chips.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setFilter(c.key)}
                  className="px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors"
                  style={
                    filter === c.key
                      ? { background: FOREST, borderColor: FOREST, color: "#fff" }
                      : { background: "#fff", borderColor: "#e2e8f0", color: "#64748b" }
                  }
                >
                  {c.label}
                </button>
              ))}
            </div>
            {visible.length === 0 ? (
              <p className="text-center py-12 text-sm text-muted-foreground">
                {t("cart.noItemsFilter")}
              </p>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 pb-6">
                {visible.map((l: any) => (
                  <ListingCard key={l.id} listing={l} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}