/**
 * Pro Max 2027 bottom dock — single musicStore engine (no second <audio>).
 */
import { useEffect, useState } from "react";
import {
  Heart,
  ListMusic,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  getMusicState,
  musicCycleRepeat,
  musicPlayPrev,
  musicSeek,
  musicSetUiMode,
  musicSkipNext,
  musicToggleMute,
  musicTogglePlay,
  musicToggleShuffle,
  patchMusicState,
  subscribeMusicState,
  gAudio,
} from "@/lib/musicStore";

function fmt(s: number) {
  if (!s || s < 0 || !Number.isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

type Props = {
  liked: Set<number>;
  onToggleLike: (id: number) => void;
  onToggleRail?: () => void;
  onExpand?: () => void;
};

export default function MusicDockPlayer({ liked, onToggleLike, onToggleRail, onExpand }: Props) {
  const { t } = useTranslation();
  const [, tick] = useState(0);
  useEffect(() => subscribeMusicState(() => tick((n) => n + 1)), []);

  const s = getMusicState();
  if (!s.track) return null;

  const track = s.track;
  const displayDuration =
    s.duration > 0
      ? s.duration
      : Number(track.duration_seconds ?? 0) > 0
        ? Number(track.duration_seconds)
        : 0;
  const pct = displayDuration > 0 ? Math.min(100, (s.currentTime / displayDuration) * 100) : 0;
  const isLiked = liked.has(track.id);

  const seekFromX = (clientX: number, el: HTMLElement) => {
    if (!displayDuration) return;
    const r = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    musicSeek(ratio * displayDuration);
  };

  return (
    <div className="fm27-dock" data-testid="music-dock-player">
      <div className="fm27-dock-track">
        <button type="button" onClick={onExpand} aria-label={t("music.expand", { defaultValue: "Expand" })}>
          {track.cover_url ? (
            <img src={track.cover_url} alt="" />
          ) : (
            <div style={{ width: 56, height: 56, borderRadius: 8, background: "#222" }} />
          )}
        </button>
        <div className="fm27-dock-meta">
          <div className="t">{track.title}</div>
          <div className="a">{track.artist}</div>
        </div>
        <button
          type="button"
          className="fm27-icon-btn"
          aria-label={t("music.favorite", { defaultValue: "Favorite" })}
          onClick={() => onToggleLike(track.id)}
          style={{ width: 36, height: 36, border: 0, background: "transparent" }}
        >
          <Heart
            size={18}
            className={isLiked ? "text-[#1ED760] fill-[#1ED760]" : "text-white/70"}
          />
        </button>
      </div>

      <div className="fm27-dock-controls">
        <div className="fm27-dock-buttons">
          <button
            type="button"
            aria-label={t("music.shuffle")}
            onClick={() => musicToggleShuffle()}
            style={{ background: "transparent", border: 0, color: s.shuffle ? "#1ED760" : "rgba(255,255,255,0.7)" }}
          >
            <Shuffle size={16} />
          </button>
          <button
            type="button"
            aria-label={t("music.previous")}
            onClick={() => musicPlayPrev()}
            style={{ background: "transparent", border: 0, color: "#fff" }}
          >
            <SkipBack size={20} />
          </button>
          <button
            type="button"
            className="fm27-play"
            aria-label={s.playing ? t("music.pause") : t("music.play")}
            onClick={() => musicTogglePlay()}
          >
            {s.playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
          </button>
          <button
            type="button"
            aria-label={t("music.next")}
            onClick={() => musicSkipNext()}
            style={{ background: "transparent", border: 0, color: "#fff" }}
          >
            <SkipForward size={20} />
          </button>
          <button
            type="button"
            aria-label={t("music.repeat")}
            onClick={() => musicCycleRepeat()}
            style={{
              background: "transparent",
              border: 0,
              color: s.repeat !== "off" ? "#1ED760" : "rgba(255,255,255,0.7)",
            }}
          >
            {s.repeat === "one" ? <Repeat1 size={16} /> : <Repeat size={16} />}
          </button>
        </div>
        <div className="fm27-seek">
          <span>{fmt(s.currentTime)}</span>
          <div
            className="fm27-seek-bar"
            onClick={(e) => seekFromX(e.clientX, e.currentTarget)}
            role="slider"
            aria-valuemin={0}
            aria-valuemax={Math.floor(displayDuration)}
            aria-valuenow={Math.floor(s.currentTime)}
            tabIndex={0}
          >
            <div className="track" />
            <div className="fill" style={{ width: `${pct}%` }} />
            <div className="knob" style={{ left: `${pct}%` }} />
          </div>
          <span>{fmt(displayDuration)}</span>
        </div>
      </div>

      <div className="fm27-dock-right">
        <div className="fm27-vol">
          <button
            type="button"
            aria-label={s.muted ? t("music.unmute") : t("music.mute")}
            onClick={() => musicToggleMute()}
            style={{ background: "transparent", border: 0, color: "#fff" }}
          >
            {s.muted || s.volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={s.muted ? 0 : s.volume}
            aria-label={t("music.volume")}
            onChange={(e) => {
              const v = Number(e.target.value);
              gAudio.volume = v;
              gAudio.muted = v === 0;
              patchMusicState({ volume: v, muted: v === 0 });
            }}
          />
        </div>
        <button
          type="button"
          className="fm27-icon-btn"
          aria-label={t("music.queue")}
          onClick={onToggleRail}
          style={{ width: 36, height: 36 }}
        >
          <ListMusic size={16} />
        </button>
        <button
          type="button"
          className="fm27-icon-btn"
          aria-label={t("music.expand", { defaultValue: "Expand" })}
          onClick={() => {
            musicSetUiMode("full");
            onExpand?.();
          }}
          style={{ width: 36, height: 36 }}
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  );
}
