import { musicEnabled } from "@/lib/musicFeature";
import * as engine from "@/lib/musicStore";
import { registerMusicFocus } from "@/lib/musicFocus";
/**
 * Global Flexa Music chrome — MINI / FLOATING / EDGE_HIDDEN / opens FULL on /music.
 * Single musicStore engine — never a second <audio>.
 * Portaled to document.body so overflow-x-hidden app shells cannot clip edge handles.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Maximize2,
  Minus,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import {
  getMusicState,
  musicSkipNext,
  musicPlayPrev,
  musicSetFloatPos,
  musicSetUiMode,
  musicStop,
  musicTogglePlay,
  subscribeMusicState,
} from "@/lib/musicStore";
import { isMusicAdBreakActive, subscribeMusicAdBreakActive } from "@/lib/musicAdBreak";

function fmtDur(s: number): string {
  if (!s || s < 0 || !Number.isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

function CoverThumb({ src, title }: { src: string | null; title: string }) {
  const [err, setErr] = useState(false);
  if (src && !err) {
    return <img src={src} alt={title} onError={() => setErr(true)} className="h-full w-full object-cover" />;
  }
  return (
    <div
      className="flex h-full w-full items-center justify-center text-sm font-bold text-white"
      style={{ background: "linear-gradient(135deg,#18181F,#FF7900)" }}
    >
      {title[0]?.toUpperCase() ?? "♪"}
    </div>
  );
}

const EDGE_W = 36;
const FLOAT_W = 300;
const CARD_H = 64;

function loadEdge(): { x: number; y: number; side: "left" | "right" } {
  try {
    const raw = localStorage.getItem("gmp_edge_v2");
    if (raw) return JSON.parse(raw);
  } catch {
    /* */
  }
  return { x: 16, y: 120, side: "right" };
}

function saveEdge(x: number, y: number, side: "left" | "right") {
  try {
    localStorage.setItem("gmp_edge_v2", JSON.stringify({ x, y, side }));
  } catch {
    /* */
  }
}

export default function GlobalMusicPlayer() {
  useEffect(() => {
    registerMusicFocus(engine);
    return () => {
      registerMusicFocus(undefined);
      if (!musicEnabled()) engine.shutdownMusic();
    };
  }, []);
  const [location, navigate] = useLocation();
  const { t } = useTranslation();
  const [, tick] = useState(0);
  const [adBreak, setAdBreak] = useState(() => isMusicAdBreakActive());
  const dragRef = useRef<{ ox: number; oy: number; sx: number; sy: number } | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => subscribeMusicState(() => tick((n) => n + 1)), []);
  useEffect(() => subscribeMusicAdBreakActive(setAdBreak), []);

  const s = getMusicState();
  const onMusicPage = /^\/music(\/|$)/.test(location);

  // When leaving /music with a track, default to mini if still "full"
  useEffect(() => {
    if (!onMusicPage && s.track && s.uiMode === "full") musicSetUiMode("mini");
  }, [onMusicPage, s.track, s.uiMode]);

  const openFull = useCallback(() => {
    musicSetUiMode("full");
    navigate("/music");
  }, [navigate]);

  const clampFloat = useCallback((x: number, y: number) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const nav = 64;
    return {
      x: Math.max(8, Math.min(vw - FLOAT_W - 8, x)),
      y: Math.max(8, Math.min(vh - CARD_H - nav - 8, y)),
    };
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (s.uiMode !== "floating" && s.uiMode !== "edge_hidden") return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { ox: s.floatX, oy: s.floatY, sx: e.clientX, sy: e.clientY };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    if (s.uiMode === "edge_hidden") {
      const inward = s.edgeSide === "right" ? dragRef.current.sx - e.clientX : e.clientX - dragRef.current.sx;
      if (inward > 36) {
        const restored = clampFloat(
          s.edgeSide === "right" ? window.innerWidth - FLOAT_W - 16 : 16,
          s.floatY,
        );
        musicSetFloatPos(restored.x, restored.y, s.edgeSide);
        musicSetUiMode("floating");
        saveEdge(restored.x, restored.y, s.edgeSide);
        dragRef.current = { ox: restored.x, oy: restored.y, sx: e.clientX, sy: e.clientY };
      }
      return;
    }
    const nx = dragRef.current.ox + (e.clientX - dragRef.current.sx);
    const ny = dragRef.current.oy + (e.clientY - dragRef.current.sy);
    const c = clampFloat(nx, ny);
    musicSetFloatPos(c.x, c.y);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    if (s.uiMode === "floating") {
      const nx = dragRef.current.ox + (e.clientX - dragRef.current.sx);
      const ny = dragRef.current.oy + (e.clientY - dragRef.current.sy);
      const edgeZone = 28;
      if (nx < edgeZone) {
        musicSetFloatPos(0, clampFloat(0, ny).y, "left");
        musicSetUiMode("edge_hidden");
        saveEdge(0, clampFloat(0, ny).y, "left");
      } else if (nx + FLOAT_W > window.innerWidth - edgeZone) {
        const y = clampFloat(0, ny).y;
        musicSetFloatPos(window.innerWidth - EDGE_W, y, "right");
        musicSetUiMode("edge_hidden");
        saveEdge(window.innerWidth - EDGE_W, y, "right");
      } else {
        const c = clampFloat(nx, ny);
        musicSetFloatPos(c.x, c.y);
        saveEdge(c.x, c.y, s.edgeSide);
      }
    }
    dragRef.current = null;
  };

  // Hydrate float pos once
  useEffect(() => {
    const saved = loadEdge();
    if (s.floatX === 16 && s.floatY === 0) {
      musicSetFloatPos(saved.x, saved.y, saved.side);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!s.track || adBreak) return null;
  // Full player lives inside FlexaMusic page chrome when on /music with uiMode full
  if (onMusicPage && (s.uiMode === "full" || s.uiMode === "mini")) return null;

  const { track, playing, currentTime, duration, uiMode, floatX, floatY, edgeSide } = s;
  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const charcoal = "#0B0B0F";
  const accent = "#1ED760";

  const mount =
    typeof document !== "undefined" ? document.body : null;
  const portal = (node: ReactNode) =>
    mount ? createPortal(node, mount) : <>{node}</>;

  if (uiMode === "edge_hidden") {
    const left = edgeSide === "left";
    const top = Math.max(72, Math.min(floatY || 160, (typeof window !== "undefined" ? window.innerHeight : 800) - 120));
    return portal(
      <div
        role="button"
        tabIndex={0}
        aria-label={t("music.restorePlayer", { defaultValue: "Restore player" })}
        data-testid="music-edge-handle"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onClick={() => {
          const restored = clampFloat(left ? 16 : window.innerWidth - FLOAT_W - 16, top);
          musicSetFloatPos(restored.x, restored.y, edgeSide);
          musicSetUiMode("floating");
          saveEdge(restored.x, restored.y, edgeSide);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") (e.currentTarget as HTMLElement).click();
        }}
        style={{
          position: "fixed",
          top,
          ...(left ? { left: 0 } : { right: 0 }),
          width: EDGE_W,
          height: 56,
          zIndex: 90,
          background: accent,
          borderRadius: left ? "0 18px 18px 0" : "18px 0 0 18px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 4,
          color: "#fff",
          cursor: "pointer",
          boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
          touchAction: "none",
        }}
      >
        {left ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        <Music2 size={14} />
      </div>,
    );
  }

  if (uiMode === "floating") {
    return portal(
      <div
        ref={cardRef}
        data-testid="music-floating-player"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        style={{
          position: "fixed",
          left: floatX,
          top: floatY,
          width: FLOAT_W,
          zIndex: 85,
          background: charcoal,
          borderRadius: 16,
          boxShadow: "0 10px 28px rgba(0,0,0,0.4)",
          border: "1px solid rgba(255,255,255,0.08)",
          color: "#fff",
          touchAction: "none",
          userSelect: "none",
        }}
      >
        <div className="flex items-center gap-2 px-2.5 py-2">
          <button type="button" className="h-10 w-10 shrink-0 overflow-hidden rounded-lg" onClick={openFull}>
            <CoverThumb src={track.cover_url} title={track.title} />
          </button>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={openFull}>
            <div className="truncate text-[13px] font-extrabold">{track.title}</div>
            <div className="truncate text-[11px] text-white/60">{track.artist}</div>
          </button>
          <button
            type="button"
            aria-label={playing ? t("music.pause", { defaultValue: "Pause" }) : t("music.play", { defaultValue: "Play" })}
            className="flex h-8 w-8 items-center justify-center rounded-full"
            style={{ background: accent }}
            onClick={() => musicTogglePlay()}
          >
            {playing ? <Pause size={14} fill="#fff" /> : <Play size={14} fill="#fff" className="ml-0.5" />}
          </button>
          <button type="button" aria-label={t("music.expand", { defaultValue: "Expand" })} onClick={openFull}>
            <Maximize2 size={15} className="text-white/70" />
          </button>
          <button
            type="button"
            aria-label={t("music.close", { defaultValue: "Close" })}
            onClick={() => musicStop()}
          >
            <X size={16} className="text-white/70" />
          </button>
        </div>
      </div>,
    );
  }

  // MINI — docked above bottom nav (marketplace routes)
  return portal(
    <div
      data-testid="music-mini-player"
      className="fixed inset-x-3 z-[80] overflow-hidden rounded-2xl border border-white/10 shadow-xl"
      style={{ bottom: 72, background: charcoal, color: "#fff", minHeight: CARD_H }}
    >
      <div className="absolute inset-x-0 top-0 h-0.5 bg-black/30">
        <div className="h-full" style={{ width: `${pct}%`, background: accent }} />
      </div>
      <div className="flex items-center gap-2 px-2.5 py-2.5">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={openFull}>
          <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
            <CoverThumb src={track.cover_url} title={track.title} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-extrabold">{track.title}</span>
            <span className="block truncate text-[11px] text-white/60">{track.artist}</span>
          </span>
        </button>
        <button type="button" aria-label={t("music.previous", { defaultValue: "Previous" })} onClick={() => musicPlayPrev()}>
          <SkipBack size={18} />
        </button>
        <button
          type="button"
          aria-label={playing ? t("music.pause", { defaultValue: "Pause" }) : t("music.play", { defaultValue: "Play" })}
          className="flex h-9 w-9 items-center justify-center rounded-full"
          style={{ background: accent }}
          onClick={() => musicTogglePlay()}
        >
          {playing ? <Pause size={15} fill="#fff" /> : <Play size={15} fill="#fff" className="ml-0.5" />}
        </button>
        <button type="button" aria-label={t("music.next", { defaultValue: "Next" })} onClick={() => musicSkipNext()}>
          <SkipForward size={18} />
        </button>
        <button type="button" aria-label={t("music.expand", { defaultValue: "Expand" })} onClick={openFull}>
          <ChevronUp size={18} className="text-white/70" />
        </button>
        <button
          type="button"
          aria-label={t("music.minimize", { defaultValue: "Minimize" })}
          onClick={() => {
            const pos = clampFloat(window.innerWidth - FLOAT_W - 16, window.innerHeight - 180);
            musicSetFloatPos(pos.x, pos.y, "right");
            musicSetUiMode("floating");
            saveEdge(pos.x, pos.y, "right");
          }}
        >
          <Minus size={18} className="text-white/70" />
        </button>
        <span className="hidden text-[10px] tabular-nums text-white/45 sm:inline">
          {fmtDur(currentTime)} / {fmtDur(duration)}
        </span>
      </div>
    </div>,
  );
}
