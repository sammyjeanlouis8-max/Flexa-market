import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyEmpty, BeautyShell } from "@/components/beauty/BeautyShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import {
  createBeautyPortfolioItem,
  deleteBeautyPortfolioItem,
  fetchMyBeautyBusiness,
  type BeautyPagination,
  type BeautyPortfolioItem,
} from "@/lib/beautyApi";
import { CenterNav } from "./CenterNav";

const DRAFT_KEY = (id: number) => `flexa_beauty_portfolio_draft_${id}_v1`;
const PORTFOLIO_PAGE = 48;

export default function BeautyCenterPortfolio() {
  const { businessId } = useParams<{ businessId: string }>();
  return (
    <BeautyPageGate requireAuth>
      <BeautyShell title="Portfolio">
        <Body id={Number(businessId)} />
      </BeautyShell>
    </BeautyPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<BeautyPortfolioItem[]>([]);
  const [pagination, setPagination] = useState<BeautyPagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load(reset = true) {
    if (reset) setLoading(true);
    fetchMyBeautyBusiness(id, { portfolioLimit: PORTFOLIO_PAGE, portfolioOffset: 0 })
      .then((d) => {
        setItems(d.portfolio ?? []);
        setPagination(d.portfolioPagination ?? {
          limit: PORTFOLIO_PAGE,
          offset: 0,
          total: (d.portfolio ?? []).length,
          hasMore: false,
          nextOffset: null,
        });
      })
      .catch(() => {
        setItems([]);
        setPagination(null);
      })
      .finally(() => setLoading(false));
  }

  async function loadMore() {
    if (!pagination?.hasMore || pagination.nextOffset == null) return;
    setLoadingMore(true);
    try {
      const d = await fetchMyBeautyBusiness(id, {
        portfolioLimit: PORTFOLIO_PAGE,
        portfolioOffset: pagination.nextOffset,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...(d.portfolio ?? []).filter((item) => !seen.has(item.id))];
      });
      setPagination(d.portfolioPagination ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load more");
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY(id));
      if (!raw) return;
      const parsed = JSON.parse(raw) as { photos?: string[]; caption?: string };
      if (parsed.photos?.length) setPhotos(parsed.photos);
      if (parsed.caption) setCaption(parsed.caption);
    } catch {
      /* ignore */
    }
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY(id), JSON.stringify({ photos, caption }));
      } catch {
        /* ignore */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [id, photos, caption]);

  async function onAdd() {
    const imageUrl = photos[0];
    if (!imageUrl) {
      setError(
        t("beauty.photoRequired", {
          defaultValue: "Upload a portfolio photo before saving.",
        }),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createBeautyPortfolioItem(id, {
        mediaUrl: imageUrl,
        imageUrl,
        title: caption.trim(),
        status: "published",
      });
      setPhotos([]);
      setCaption("");
      localStorage.removeItem(DRAFT_KEY(id));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add portfolio item");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(itemId: number) {
    try {
      await deleteBeautyPortfolioItem(id, itemId);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  }

  return (
    <div>
      <CenterNav businessId={id} />
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("beauty.loading")}</p>
      ) : items.length === 0 ? (
        <BeautyEmpty title={t("beauty.emptyPortfolioTitle")} body="" />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {items.map((item) => (
              <div key={item.id} className="relative aspect-square overflow-hidden rounded-xl bg-[hsl(350,25%,92%)]">
                <img
                  src={item.mediaUrl || item.imageUrl || ""}
                  alt={item.title || item.caption || ""}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => void onDelete(item.id)}
                  className="absolute right-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white"
                >
                  {t("beauty.delete")}
                </button>
              </div>
            ))}
          </div>
          {pagination?.hasMore ? (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
              className="w-full rounded-xl border border-[hsl(350,20%,88%)] bg-white px-4 py-2.5 text-sm font-bold disabled:opacity-60"
            >
              {loadingMore
                ? t("common.loading", { defaultValue: "Loading…" })
                : t("beauty.loadMore", { defaultValue: "Load more" })}
            </button>
          ) : null}
        </div>
      )}

      <div className="mt-4 space-y-2 rounded-2xl border border-[hsl(350,20%,88%)] bg-white p-3">
        <p className="text-sm font-extrabold">{t("beauty.addPortfolio")}</p>
        <WasabiPhotoField
          value={photos}
          onChange={setPhotos}
          max={1}
          required
          label={t("beauty.portfolioPhoto", { defaultValue: "Portfolio photo" })}
          primaryClassName="bg-[hsl(350,45%,38%)] text-white"
          outlineClassName="border border-[hsl(350,20%,88%)] bg-white text-[hsl(350,45%,30%)]"
        />
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={t("beauty.caption", { defaultValue: "Caption (optional)" })}
          className="w-full rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm"
        />
        {error && (
          <p className="text-xs font-semibold text-red-600" role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onAdd()}
          className="rounded-xl bg-[hsl(350,45%,38%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {t("beauty.save")}
        </button>
      </div>
    </div>
  );
}
