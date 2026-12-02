import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import {
  createServicesPortfolioItem,
  deleteServicesPortfolioItem,
  fetchMyServicesBusiness,
  type ServicesPortfolioItem,
} from "@/lib/servicesApi";
import { CenterNav } from "./CenterNav";

const DRAFT_KEY = (id: number) => `flexa_services_portfolio_draft_${id}_v1`;

export default function ServicesCenterPortfolio() {
  const { businessId } = useParams<{ businessId: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell title="Portfolio">
        <Body id={Number(businessId)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<ServicesPortfolioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [photos, setPhotos] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load() {
    setLoading(true);
    fetchMyServicesBusiness(id)
      .then((d) => setItems(d.portfolio ?? []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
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
        t("services.photoRequired", {
          defaultValue: "Upload a portfolio photo before saving.",
        }),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createServicesPortfolioItem(id, {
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
      await deleteServicesPortfolioItem(id, itemId);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  }

  return (
    <div>
      <CenterNav businessId={id} />
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("services.loading")}</p>
      ) : items.length === 0 ? (
        <ServicesEmpty title={t("services.emptyPortfolioTitle")} body="" />
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((item) => (
            <div key={item.id} className="relative aspect-square overflow-hidden rounded-xl bg-[hsl(152,25%,92%)]">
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
                {t("services.delete")}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 space-y-2 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3">
        <p className="text-sm font-extrabold">{t("services.addPortfolio")}</p>
        <WasabiPhotoField
          value={photos}
          onChange={setPhotos}
          max={1}
          required
          label={t("services.portfolioPhoto", { defaultValue: "Portfolio photo" })}
          primaryClassName="bg-[hsl(152,45%,38%)] text-white"
          outlineClassName="border border-[hsl(152,20%,88%)] bg-white text-[hsl(152,45%,28%)]"
        />
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={t("services.caption", { defaultValue: "Caption (optional)" })}
          className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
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
          className="rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {t("services.save")}
        </button>
      </div>
    </div>
  );
}
