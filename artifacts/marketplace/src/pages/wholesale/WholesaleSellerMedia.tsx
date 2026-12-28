import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleSellerMedia } from "@/lib/wholesaleApi";

type MediaRow = { productId: number; title: string; url: string; status: string };

export default function WholesaleSellerMedia() {
  const { t } = useTranslation();
  const [photos, setPhotos] = useState<MediaRow[]>([]);
  const [videos, setVideos] = useState<MediaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWholesaleSellerMedia();
      setPhotos(data.photos);
      setVideos(data.videos);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load media");
      setPhotos([]);
      setVideos([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.mediaTitle", { defaultValue: "Media library" })}
        subtitle={t("wholesale.mediaSubtitle", {
          defaultValue: "Photos and videos from your product listings",
        })}
      >
        {error && (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {loading ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="aspect-square animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        ) : photos.length === 0 && videos.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.mediaEmptyTitle", { defaultValue: "No media library yet" })}
            body={t("wholesale.mediaEmptyBody", {
              defaultValue: "Product photos from your listings appear here.",
            })}
            action={
              <Link href="/wholesale/seller?new=1" className="text-sm font-semibold underline">
                {t("wholesale.addProduct", { defaultValue: "Add Product" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-6">
            <section>
              <h2 className="mb-2 text-sm font-bold">
                {t("wholesale.photos", { defaultValue: "Photos" })} ({photos.length})
              </h2>
              {photos.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("wholesale.noPhotos", { defaultValue: "No product photos yet." })}
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {photos.map((p, i) => (
                    <Link
                      key={`${p.url}-${i}`}
                      href={`/wholesale/seller/products/${p.productId}/edit`}
                      className="group block overflow-hidden rounded-xl border border-border/70 bg-muted"
                      title={p.title}
                    >
                      <img
                        src={p.url}
                        alt={p.title}
                        className="aspect-square w-full object-cover transition group-hover:opacity-90"
                      />
                    </Link>
                  ))}
                </div>
              )}
            </section>
            <section>
              <h2 className="mb-2 text-sm font-bold">
                {t("wholesale.videos", { defaultValue: "Videos" })} ({videos.length})
              </h2>
              {videos.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("wholesale.noVideos", { defaultValue: "No product videos yet." })}
                </p>
              ) : (
                <div className="space-y-2">
                  {videos.map((v, i) => (
                    <Link
                      key={`${v.url}-${i}`}
                      href={`/wholesale/seller/products/${v.productId}/edit`}
                      className="block truncate rounded-xl border border-border/70 bg-white px-3 py-2 text-sm font-semibold hover:bg-[#ECFDF5]"
                    >
                      {v.title}
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
