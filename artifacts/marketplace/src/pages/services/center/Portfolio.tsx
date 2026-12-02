import { useEffect, useRef, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  createServicesPortfolioItem,
  deleteServicesPortfolioItem,
  fetchMyServicesBusiness,
  type ServicesPortfolioItem,
} from "@/lib/servicesApi";
import { uploadMarketImage } from "@/lib/mediaUpload";
import { CenterNav } from "./CenterNav";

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
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<ServicesPortfolioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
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

  async function onFileChange(file: File | null) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const url = await uploadMarketImage(file, { fallbackName: "services-portfolio.jpg" });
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
      setError(t("services.photoRequired", { defaultValue: "Upload a photo before saving" }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createServicesPortfolioItem(id, {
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
    await deleteServicesPortfolioItem(id, itemId);
    load();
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
              <img src={item.mediaUrl || item.imageUrl || ""} alt={item.title || item.caption || ""} className="h-full w-full object-cover" />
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
          className="w-full rounded-lg border border-dashed border-[hsl(152,20%,75%)] px-3 py-3 text-sm font-semibold text-[hsl(152,40%,25%)] disabled:opacity-60"
        >
          {busy
            ? t("services.uploading", { defaultValue: "Uploading…" })
            : t("services.choosePhoto", { defaultValue: "Choose or take a photo" })}
        </button>
        {previewUrl ? (
          <div className="relative overflow-hidden rounded-xl bg-[hsl(152,25%,92%)]">
            <img src={previewUrl} alt="" className="max-h-48 w-full object-cover" />
            <button
              type="button"
              onClick={() => setPreviewUrl(null)}
              className="absolute right-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white"
            >
              {t("services.remove", { defaultValue: "Remove" })}
            </button>
          </div>
        ) : null}
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Caption"
          className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
        />
        {error ? <p className="text-xs font-semibold text-red-600">{error}</p> : null}
        <button
          type="button"
          disabled={busy || !previewUrl}
          onClick={() => void onAdd()}
          className="rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {t("services.save")}
        </button>
      </div>
    </div>
  );
}
