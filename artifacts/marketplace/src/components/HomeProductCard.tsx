import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { ImageIcon, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { listingImageProps } from "@/lib/listingImage";
import {
  GRID_VIDEO_VISIBILITY_THRESHOLD,
  isGridVideoAutoplayEnabled,
  releaseGridVideo,
  requestGridVideoPlay,
} from "@/lib/gridVideoAutoplay";
import { toPlayableProductVideoUrl } from "@/lib/boostedDealVideo";

export type HomeProductProps = {
  imageUrl: string;
  formattedPrice: string;
  title: string;
  onOpen: () => void;
  /** Seller-uploaded product video — autoplays muted while the tile is on screen. */
  videoUrl?: string | null;
  /** Discrete Sponsored badge for paid Boost listings only */
  sponsored?: boolean;
  priority?: boolean;
  testId?: string;
};

/**
 * Home-only product tile: image (3:4) + price. Optional listing video autoplays
 * muted in-grid (TikTok Shop style) when the seller attached a product video.
 * Full ListingCard remains for search and other surfaces.
 */
export function HomeProductCard({
  imageUrl,
  formattedPrice,
  title,
  onOpen,
  videoUrl = null,
  sponsored = false,
  priority = false,
  testId,
}: HomeProductProps) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const mediaRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgProps = listingImageProps({ priority, variant: "card" });
  const playableVideo = toPlayableProductVideoUrl(videoUrl);
  const hasProductVideo = Boolean(playableVideo) && !videoFailed;
  const showImg = Boolean(imageUrl?.trim()) && !failed;

  useEffect(() => {
    setVideoFailed(false);
  }, [playableVideo]);

  useEffect(() => {
    if (!hasProductVideo || !isGridVideoAutoplayEnabled()) return;
    const root = mediaRef.current;
    const vid = videoRef.current;
    if (!root || !vid || typeof IntersectionObserver === "undefined") return;

    let visible = false;
    const sync = () => {
      if (visible && !document.hidden && isGridVideoAutoplayEnabled()) {
        void requestGridVideoPlay(vid);
      } else {
        releaseGridVideo(vid);
      }
    };

    const obs = new IntersectionObserver(
      ([entry]) => {
        visible = !!entry?.isIntersecting && entry.intersectionRatio >= GRID_VIDEO_VISIBILITY_THRESHOLD;
        sync();
      },
      { threshold: [0, GRID_VIDEO_VISIBILITY_THRESHOLD, 0.5, 0.75, 1] },
    );
    obs.observe(root);

    const onVisibility = () => sync();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      obs.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      releaseGridVideo(vid);
    };
  }, [hasProductVideo, playableVideo]);

  return (
    <button
      type="button"
      className="fm-home-card"
      onClick={onOpen}
      aria-label={`${title}, ${formattedPrice}`}
      data-testid={testId}
      data-has-product-video={hasProductVideo ? "true" : "false"}
    >
      <div className="fm-home-image fm-desktop-uniform-media" ref={mediaRef}>
        {hasProductVideo ? (
          <>
            {showImg ? (
              <img
                src={imageUrl}
                alt=""
                aria-hidden="true"
                className="fm-home-video-poster"
                loading={imgProps.loading}
                decoding={imgProps.decoding}
                sizes={imgProps.sizes}
                {...({ fetchPriority: imgProps.fetchPriority } as ImgHTMLAttributes<HTMLImageElement>)}
                onError={() => setFailed(true)}
              />
            ) : null}
            <video
              ref={videoRef}
              src={playableVideo!}
              className="fm-home-video"
              muted
              playsInline
              loop
              preload="metadata"
              poster={showImg ? imageUrl : undefined}
              onError={() => {
                setVideoFailed(true);
                releaseGridVideo(videoRef.current);
              }}
              data-testid={testId ? `${testId}-video` : "home-product-video"}
            />
          </>
        ) : showImg ? (
          <img
            src={imageUrl}
            alt={title}
            loading={imgProps.loading}
            decoding={imgProps.decoding}
            sizes={imgProps.sizes}
            {...({ fetchPriority: imgProps.fetchPriority } as ImgHTMLAttributes<HTMLImageElement>)}
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="fm-home-image-fallback" aria-hidden>
            <ImageIcon className="h-7 w-7 text-muted-foreground/50" />
          </div>
        )}
        {sponsored ? (
          <span className="fm-home-sponsored" data-testid="listing-boost-badge">
            <Zap className="h-2.5 w-2.5" aria-hidden />
            {t("listing.sponsored", { defaultValue: "Sponsored" })}
          </span>
        ) : null}
      </div>
      <div className="fm-home-price">{formattedPrice}</div>
    </button>
  );
}

export default HomeProductCard;
