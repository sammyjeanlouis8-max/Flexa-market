import { useEffect, useRef, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyEmpty, BeautyShell } from "@/components/beauty/BeautyShell";
import {
  createBeautyPortfolioItem,
  deleteBeautyPortfolioItem,
  fetchMyBeautyBusiness,
  type BeautyPortfolioItem,
} from "@/lib/beautyApi";
import { uploadMarketImage } from "@/lib/mediaUpload";
import { CenterNav } from "./CenterNav";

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
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<BeautyPortfolioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load() {
    setLoading(true);
    fetchMyBeautyBusiness(id)
      .then((d) => setItems(d.portfolio ?? []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, [id]);

  async function onFileChange(file: File | null) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const url = await uploadMarketImage(file, { fallbackName: "beauty-portfolio.jpg" });
      setPreviewUrl(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
      setPreviewUrl(null);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onAdd() {
    if (!previewUrl) {
      setError(t("beauty.photoRequired", { defaultValue: "Upload a photo before saving" }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createBeautyPortfolioItem(id, {
        mediaUrl: previewUrl,
        title: caption.trim(),
        status: "published",
      });
      setPreviewUrl(null);
      setCaption("");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(itemId: number) {
    await deleteBeautyPortfolioItem(id, itemId);
    load();
  }

  return (
    <div>
      <CenterNav businessId={id} />
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("beauty.loading")}</p>
      ) : items.length === 0 ? (
        <BeautyEmpty title={t("beauty.emptyPortfolioTitle")} body="" />
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((item) => (
            <div key={item.id} className="relative aspect-square overflow-hidden rounded-xl bg-[hsl(350,25%,92%)]">
              <img src={item.mediaUrl || item.imageUrl || ""} alt={item.title || item.caption || ""} className="h-full w-full object-cover" />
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
      )}

      <div className="mt-4 space-y-2 rounded-2xl border border-[hsl(350,20%,88%)] bg-white p-3">
        <p className="text-sm font-extrabold">{t("beauty.addPortfolio")}</p>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => void onFileChange(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="w-full rounded-lg border border-dashed border-[hsl(350,20%,75%)] px-3 py-3 text-sm font-semibold text-[hsl(350,40%,30%)] disabled:opacity-60"
        >
          {busy
            ? t("beauty.uploading", { defaultValue: "Uploading…" })
            : t("beauty.choosePhoto", { defaultValue: "Choose or take a photo" })}
        </button>
        {previewUrl ? (
          <div className="relative overflow-hidden rounded-xl bg-[hsl(350,25%,92%)]">
            <img src={previewUrl} alt="" className="max-h-48 w-full object-cover" />
            <button
              type="button"
              onClick={() => setPreviewUrl(null)}
              className="absolute right-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white"
            >
              {t("beauty.remove", { defaultValue: "Remove" })}
            </button>
          </div>
        ) : null}
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Caption"
          className="w-full rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm"
        />
        {error ? <p className="text-xs font-semibold text-red-600">{error}</p> : null}
        <button
          type="button"
          disabled={busy || !previewUrl}
          onClick={() => void onAdd()}
          className="rounded-xl bg-[hsl(350,45%,38%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {t("beauty.save")}
        </button>
      </div>
    </div>
  );
}
