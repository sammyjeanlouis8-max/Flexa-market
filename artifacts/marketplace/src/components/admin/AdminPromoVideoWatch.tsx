import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  boostId: number;
  direct?: boolean;
  hasVideo?: boolean;
  playUrl?: string | null;
  posterUrl?: string | null;
  title?: string | null;
};

/**
 * Compact thumb + Watch button with in-page modal player for Admin Boosts.
 * Preview only — never hits impression / view / budget endpoints.
 */
export default function AdminPromoVideoWatch({
  boostId,
  direct = false,
  hasVideo,
  playUrl: initialPlayUrl,
  posterUrl,
  title,
}: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [playUrl, setPlayUrl] = useState<string | null>(initialPlayUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const refreshed = useRef(false);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      if ((!force || direct) && initialPlayUrl) {
        setPlayUrl(initialPlayUrl);
        setLoading(false);
        return;
      }
      const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
      const res = await fetch(`/api/admin/boosts/${boostId}/video`, {
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 404 || data?.code === "VIDEO_UNAVAILABLE") {
          setError(t("admin.promoVideoUnavailable", { defaultValue: "Video unavailable" }));
        } else {
          setError(t("admin.promoVideoRetry", { defaultValue: "Try again" }));
        }
        setPlayUrl(null);
        return;
      }
      setPlayUrl(data.playUrl || null);
    } catch {
      setError(t("admin.promoVideoRetry", { defaultValue: "Try again" }));
      setPlayUrl(null);
    } finally {
      setLoading(false);
    }
  }, [boostId, direct, initialPlayUrl, t]);

  useEffect(() => {
    if (!open) {
      refreshed.current = false;
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.removeAttribute("src");
        videoRef.current.load();
      }
      return;
    }
    void load(false);
  }, [open, load]);

  if (!hasVideo && !initialPlayUrl) return null;

  return (
    <>
      <div className="flex items-center gap-2">
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-muted">
          {posterUrl ? (
            <img src={posterUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[10px] text-muted-foreground">
              ▶
            </div>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-[11px]"
          onClick={() => setOpen(true)}
          data-testid={`admin-promo-watch-${boostId}`}
        >
          <Play className="mr-1 h-3 w-3" />
          {t("admin.promoWatchVideo", { defaultValue: "Watch video" })}
        </Button>
      </div>

      {open ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          data-testid={`admin-promo-player-${boostId}`}
        >
          <div className="relative w-full max-w-lg overflow-hidden rounded-2xl bg-slate-950 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
              <p className="truncate text-sm font-semibold text-white">
                {title || t("admin.promoWatchVideo", { defaultValue: "Watch video" })} · #{boostId}
              </p>
              <button
                type="button"
                className="rounded-full bg-white/10 p-1.5 text-white"
                onClick={() => setOpen(false)}
                data-testid="admin-promo-player-close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-video bg-black">
              {loading ? (
                <div className="flex h-full items-center justify-center text-sm text-white/70">
                  …
                </div>
              ) : error ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
                  <p className="text-sm text-red-300">{error}</p>
                  <Button size="sm" onClick={() => void load(true)}>
                    {t("admin.promoVideoRetry", { defaultValue: "Try again" })}
                  </Button>
                </div>
              ) : playUrl ? (
                <video
                  ref={videoRef}
                  className="h-full w-full"
                  src={playUrl}
                  poster={posterUrl || undefined}
                  controls
                  autoPlay
                  playsInline
                  onError={() => {
                    if (!refreshed.current) {
                      refreshed.current = true;
                      void load(true);
                    } else {
                      setError(t("admin.promoVideoRetry", { defaultValue: "Try again" }));
                    }
                  }}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-red-300">
                  {t("admin.promoVideoUnavailable", { defaultValue: "Video unavailable" })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
