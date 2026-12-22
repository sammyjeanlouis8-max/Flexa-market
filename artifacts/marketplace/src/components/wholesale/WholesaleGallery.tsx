import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Minus, Package, Plus, X } from "lucide-react";

type GalleryProps = {
  photos: string[];
  title: string;
  index: number;
  select: (index: number) => void;
  copy: (key: string) => string;
};
type Point = { x: number; y: number };
const origin = { x: 0, y: 0 };
const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(n, limit));
const control = "flex size-11 shrink-0 items-center justify-center rounded-full bg-white/95 text-emerald-900 shadow disabled:opacity-40";

function Pager({ photos, title, index, select, copy, open }: GalleryProps & { open?: () => void }) {
  const fullscreen = !open;
  const pagerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState(origin);
  const [drag, setDrag] = useState(0);
  const points = useRef(new Map<number, Point>()).current;
  const gesture = useRef({ start: origin, pan: origin, distance: 0, scale: 1, moved: false });
  const distance = () => {
    const [a, b] = [...points.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  function zoom(value: number) {
    setScale(Math.max(1, Math.min(4, value)));
    setPan(origin);
  }
  function move(next: number) {
    zoom(1);
    setDrag(0);
    select(Math.max(0, Math.min(photos.length - 1, next)));
  }
  function start(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const point = { x: e.clientX, y: e.clientY };
    points.set(e.pointerId, point);
    if (points.size === 1) gesture.current = { start: point, pan, distance: 0, scale, moved: false };
    else if (fullscreen && points.size === 2) {
      gesture.current.distance = Math.max(1, distance());
      gesture.current.moved = true;
      setDrag(0);
    }
  }
  function track(e: PointerEvent<HTMLButtonElement>) {
    if (!points.has(e.pointerId)) return;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g.distance) {
      if (points.size === 2) zoom(g.scale * distance() / g.distance);
      return;
    }
    const x = e.clientX - g.start.x, y = e.clientY - g.start.y;
    if (Math.hypot(x, y) < 6 && !g.moved) return;
    g.moved = true;
    const { clientWidth, clientHeight } = e.currentTarget;
    if (scale > 1) {
      setPan({ x: clamp(g.pan.x + x, clientWidth * (scale - 1) / 2),
        y: clamp(g.pan.y + y, clientHeight * (scale - 1) / 2) });
    } else if (Math.abs(x) > Math.abs(y) && (x < 0 ? index < photos.length - 1 : index > 0)) {
      setDrag(clamp(x, clientWidth));
    }
  }
  function finish(e: PointerEvent<HTMLButtonElement>) {
    if (!points.delete(e.pointerId) || points.size) return;
    const g = gesture.current;
    const dx = e.clientX - g.start.x;
    setDrag(0);
    if (!g.distance && scale === 1 && Math.abs(dx) > Math.max(30, Math.abs(e.clientY - g.start.y))) {
      g.moved = true;
      move(index + (dx < 0 ? 1 : -1));
    }
  }

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!fullscreen && (document.querySelector("dialog[open]") ||
        !(event.target instanceof Node) || !pagerRef.current?.contains(event.target))) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable=true], [role=slider]")) return;
      if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(index + (event.key === "ArrowLeft" ? -1 : 1));
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });

  return (
    <div ref={pagerRef} className={fullscreen ? "relative h-full" : "relative h-[clamp(10rem,27dvh,18rem)] overflow-hidden rounded-lg bg-slate-50 dark:bg-slate-900 lg:h-[360px] lg:max-h-[55dvh]"}>
      <button type="button" data-testid="wholesale-swipe" aria-label={copy(fullscreen ? (scale > 1 ? "shrink" : "magnify") : "zoom")}
        className="relative block h-full w-full select-none overflow-hidden"
        style={{ touchAction: fullscreen ? "none" : "pan-y pinch-zoom", cursor: scale > 1 ? "zoom-out" : "zoom-in" }}
        onPointerDown={start} onPointerMove={track} onPointerUp={finish}
        onPointerCancel={() => { points.clear(); setDrag(0); gesture.current.moved = true; }}
        onClick={e => {
          if (e.detail && gesture.current.moved) return;
          if (open) open();
          else zoom(scale > 1 ? 1 : 2);
        }}>
        <span className="pointer-events-none flex h-full motion-safe:transition-transform motion-safe:duration-200"
          style={{ transform: `translate3d(calc(${-index * 100}% + ${drag}px),0,0)`, transitionDuration: drag ? "0ms" : undefined }}>
          {photos.map((src, i) => (
            <img key={i} src={src} draggable={false} alt={title} aria-hidden={index !== i}
              loading={Math.abs(index - i) <= 1 ? "eager" : "lazy"}
              className="h-full w-full shrink-0 object-contain"
              style={{ transform: i === index ? `translate(${pan.x}px,${pan.y}px) scale(${scale})` : undefined }} />
          ))}
        </span>
      </button>
      {photos.length > 1 && <>
        <button type="button" aria-label={copy("prevPhoto")} disabled={index === 0}
          className={control + " absolute left-2 top-1/2 -translate-y-1/2"} onClick={() => move(index - 1)}><ChevronLeft /></button>
        <button type="button" aria-label={copy("nextPhoto")} disabled={index === photos.length - 1}
          className={control + " absolute right-2 top-1/2 -translate-y-1/2"} onClick={() => move(index + 1)}><ChevronRight /></button>
      </>}
      <span aria-live="polite" data-testid="wholesale-image-count" className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white">{index+1}/{photos.length}</span>
      {open ? (
        <button type="button" className="absolute bottom-2 right-2 flex min-h-11 items-center gap-1 rounded-full bg-white/95 px-3 text-xs font-semibold text-emerald-900 shadow" onClick={open}>
          <Maximize2 size={15} /> {copy("zoom")}
        </button>
      ) : (
        <div className="absolute bottom-2 right-2 flex gap-2">
          <button type="button" disabled={scale <= 1} aria-label={copy("shrink")} className={control} onClick={() => zoom(scale - 1)}><Minus /></button>
          <button type="button" disabled={scale >= 4} aria-label={copy("magnify")} className={control} onClick={() => zoom(scale + 1)}><Plus /></button>
        </div>
      )}
    </div>
  );
}

export function WholesaleGallery(props: GalleryProps) {
  const { photos, title, copy, select } = props;
  const index = Math.max(0, Math.min(props.index, photos.length - 1));
  const [full, setFull] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!photos.length && full) {
      dialog.current?.close();
      setFull(false);
      return;
    }
    if (full && !dialog.current?.open) dialog.current?.showModal();
    const thumb = strip.current?.children[index] as HTMLElement | undefined;
    if (thumb && strip.current) strip.current.scrollLeft = thumb.offsetLeft - (strip.current.clientWidth - thumb.offsetWidth) / 2;
  }, [index, full, photos.length]);
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border/80 bg-white p-2 dark:bg-slate-900"
      data-testid="wholesale-pdp-gallery">
      {photos.length ? <Pager {...props} index={index} open={() => setFull(true)} /> : <div className="grid h-44 place-items-center"><Package /></div>}
      {photos.length > 1 && <div ref={strip} className="relative mt-2 flex gap-2 overflow-x-auto">
        {photos.map((src, i) => (
          <button type="button" key={i} aria-pressed={index === i} onClick={() => select(i)}
            className="size-14 shrink-0 overflow-hidden rounded-lg border-2 border-transparent bg-white aria-pressed:border-emerald-700 dark:aria-pressed:border-emerald-400">
            <img src={src} loading="lazy" alt={title+" "+(i+1)} className="size-full object-contain" />
          </button>
        ))}
      </div>}
      <dialog ref={dialog} aria-label={title} onClose={() => setFull(false)}
        className="fixed inset-0 m-auto h-dvh max-h-none w-screen max-w-none overflow-hidden bg-black p-2 text-white backdrop:bg-black"
        style={{ paddingTop: "max(8px, env(safe-area-inset-top))", paddingBottom: "max(8px, env(safe-area-inset-bottom))" }}>
        {full && photos.length > 0 && <Pager {...props} index={index} />}
        <button type="button" className="absolute right-4 flex min-h-11 items-center gap-1 rounded-full bg-white px-3 text-slate-900"
          style={{ top: "max(12px, env(safe-area-inset-top))" }} onClick={() => dialog.current?.close()}>
          <X size={18} /> {copy("close")}
        </button>
      </dialog>
    </div>
  );
}
