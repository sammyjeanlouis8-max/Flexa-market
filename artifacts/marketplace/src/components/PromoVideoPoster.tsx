import { useCallback, useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { captureVideoPosterFrame, cloudinaryVideoPoster } from "@/lib/videoPoster";

interface PromoVideoPosterProps {
  videoUrl: string | null;
  thumbnailUrl: string | null;
  title: string;
  className?: string;
}

/**
 * Home Video Promo media: muted looping playback while in view.
 * Falls back to a still poster when the clip is off-screen or unavailable.
 * Tap handling stays on the parent Link (opens /videos).
 */
export default function PromoVideoPoster({
  videoUrl,
  thumbnailUrl,
  title,
  className = "",
}: PromoVideoPosterProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const captureStartedRef = useRef(false);
  const frameCallbackRef = useRef<number | null>(null);
  const captureTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [inView, setInView] = useState(false);
  const [shouldCapture, setShouldCapture] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const initialPoster = thumbnailUrl ?? cloudinaryVideoPoster(videoUrl);
  const [storedPoster, setStoredPoster] = useState(initialPoster);
  const [capturedPoster, setCapturedPoster] = useState<string | null>(null);
  const posterUrl = storedPoster ?? capturedPoster;
  const playable = Boolean(videoUrl?.trim()) && !videoFailed;

  useEffect(() => {
    setStoredPoster(thumbnailUrl ?? cloudinaryVideoPoster(videoUrl));
    setCapturedPoster(null);
    setVideoFailed(false);
    setIsPlaying(false);
    captureStartedRef.current = false;
  }, [thumbnailUrl, videoUrl]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") {
      setInView(true);
      if (!posterUrl && videoUrl) setShouldCapture(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const visible =
          !!entry?.isIntersecting && (entry.intersectionRatio ?? 0) >= 0.35;
        setInView(visible);
        if (visible && !posterUrl && videoUrl) setShouldCapture(true);
      },
      { threshold: [0, 0.35, 0.5, 1], rootMargin: "80px" },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [posterUrl, videoUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playable) return;

    if (inView && !document.hidden) {
      video.muted = true;
      void video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
      return;
    }

    video.pause();
    setIsPlaying(false);
  }, [inView, playable, videoUrl]);

  useEffect(() => {
    const onVisibility = () => {
      const video = videoRef.current;
      if (!video || !playable) return;
      if (document.hidden || !inView) {
        video.pause();
        setIsPlaying(false);
        return;
      }
      video.muted = true;
      void video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [inView, playable]);

  const capture = useCallback((video: HTMLVideoElement) => {
    if (posterUrl) return true;
    const frame = captureVideoPosterFrame(video, 320, 568);
    if (!frame) return false;
    if (captureTimeoutRef.current) {
      clearTimeout(captureTimeoutRef.current);
      captureTimeoutRef.current = null;
    }
    setCapturedPoster(frame);
    return true;
  }, [posterUrl]);

  const startCapture = useCallback((video: HTMLVideoElement) => {
    if (captureStartedRef.current || posterUrl || playable) return;
    captureStartedRef.current = true;
    video.muted = true;
    captureTimeoutRef.current = setTimeout(() => {
      const frameAwareVideo = video as HTMLVideoElement & {
        cancelVideoFrameCallback?: (id: number) => void;
      };
      if (frameAwareVideo.cancelVideoFrameCallback && frameCallbackRef.current !== null) {
        frameAwareVideo.cancelVideoFrameCallback(frameCallbackRef.current);
      }
      frameCallbackRef.current = null;
      video.pause();
    }, 5_000);

    video.play()
      .then(() => {
        const frameAwareVideo = video as HTMLVideoElement & {
          requestVideoFrameCallback?: (callback: () => void) => number;
        };
        if (frameAwareVideo.requestVideoFrameCallback) {
          frameCallbackRef.current = frameAwareVideo.requestVideoFrameCallback(() => {
            frameCallbackRef.current = null;
            capture(video);
          });
          return;
        }
        requestAnimationFrame(() => requestAnimationFrame(() => capture(video)));
      })
      .catch(() => {
        if (captureTimeoutRef.current) {
          clearTimeout(captureTimeoutRef.current);
          captureTimeoutRef.current = null;
        }
        video.pause();
      });
  }, [capture, posterUrl, playable]);

  useEffect(() => {
    return () => {
      const video = videoRef.current as (HTMLVideoElement & {
        cancelVideoFrameCallback?: (id: number) => void;
      }) | null;
      video?.pause();
      if (video?.cancelVideoFrameCallback && frameCallbackRef.current !== null) {
        video.cancelVideoFrameCallback(frameCallbackRef.current);
      }
      if (captureTimeoutRef.current) {
        clearTimeout(captureTimeoutRef.current);
        captureTimeoutRef.current = null;
      }
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={`absolute inset-0 overflow-hidden bg-zinc-950 ${className}`}
      data-promo-autoplay={playable ? "true" : "false"}
      data-promo-playing={isPlaying ? "true" : "false"}
    >
      <div
        className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center"
        style={{
          background:
            "radial-gradient(circle at 30% 20%, rgba(249,115,22,0.55), transparent 42%), linear-gradient(145deg, #431407 0%, #111827 52%, #020617 100%)",
        }}
        aria-hidden="true"
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/30 bg-white/15 shadow-2xl backdrop-blur-md">
          <Play className="h-5 w-5 fill-white text-white" />
        </span>
        <span className="line-clamp-2 text-xs font-bold text-white/75">{title}</span>
        <span className="text-[9px] font-black uppercase tracking-[0.24em] text-primary">
          Flexa Video
        </span>
      </div>

      {posterUrl && (
        <img
          src={posterUrl}
          alt={title}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => {
            setStoredPoster(null);
            setCapturedPoster(null);
          }}
          data-testid="img-promo-poster"
        />
      )}

      {playable && (
        <video
          ref={videoRef}
          src={videoUrl!}
          muted
          playsInline
          loop
          preload="metadata"
          poster={posterUrl ?? undefined}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          data-testid="home-promo-video-player"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onError={() => {
            setVideoFailed(true);
            setIsPlaying(false);
            videoRef.current?.pause();
          }}
        />
      )}

      {!playable && !posterUrl && videoUrl && shouldCapture && (
        <video
          ref={videoRef}
          src={videoUrl}
          muted
          autoPlay
          playsInline
          preload="auto"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          onLoadedMetadata={(event) => startCapture(event.currentTarget)}
          onLoadedData={(event) => {
            if (!capture(event.currentTarget)) startCapture(event.currentTarget);
          }}
          onCanPlay={(event) => capture(event.currentTarget)}
          onPlaying={(event) => capture(event.currentTarget)}
          onError={() => {
            captureStartedRef.current = true;
            videoRef.current?.pause();
          }}
        />
      )}
    </div>
  );
}
