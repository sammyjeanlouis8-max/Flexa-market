import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import "./market-hero-carousel.css";

export interface MarketBanner {
  id: string;
  source: "official" | "seller";
  imageUrl: string;
  title: string;
  subtitle: string;
  description: string;
  buttonLabel: string;
  targetUrl: string;
  /** Real verified price string for seller banners only — never invent discounts. */
  priceLabel?: string | null;
}

interface Props {
  banners: MarketBanner[];
  onNavigate: (url: string) => void;
  t: (key: string, options?: { defaultValue?: string }) => string;
}

export default function MarketHeroCarousel({ banners, onNavigate, t }: Props) {
  const slides = banners.slice(0, 10);
  const count = slides.length;

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [timerVersion, setTimerVersion] = useState(0);

  const activeIndex = count ? index % count : 0;

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const update = () => setHidden(document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (count <= 1 || paused || hovered || focused || hidden || reducedMotion) return;
    const timer = window.setTimeout(() => {
      setIndex((current) => (current + 1) % count);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [activeIndex, count, paused, hovered, focused, hidden, reducedMotion, timerVersion]);

  const nextImageUrl = count > 1 ? slides[(activeIndex + 1) % count].imageUrl : undefined;

  useEffect(() => {
    if (!nextImageUrl) return;
    const image = new Image();
    image.src = nextImageUrl;
  }, [nextImageUrl]);

  function goToSlide(next: number) {
    if (!count) return;
    setIndex(((next % count) + count) % count);
    setTimerVersion((value) => value + 1);
  }

  if (!count) return null;

  return (
    <section
      className="fm-hero"
      data-testid="market-hero-carousel"
      tabIndex={0}
      aria-label={t("home.homepagePromotions", { defaultValue: "Homepage promotions" })}
      aria-roledescription="carousel"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          goToSlide(activeIndex - 1);
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          goToSlide(activeIndex + 1);
        }
      }}
    >
      {slides.map((slide, position) => {
        const active = position === activeIndex;
        return (
          <article
            key={slide.id}
            className={`fm-slide ${active ? "active" : ""}`}
            aria-hidden={!active}
            data-testid={active ? `market-hero-slide-${slide.source}` : undefined}
          >
            <img
              className={`fm-banner-image ${slide.source}`}
              src={slide.imageUrl}
              alt=""
              loading={position === 0 ? "eager" : "lazy"}
              decoding="async"
              {...(position === 0 ? { fetchPriority: "high" as const } : {})}
              onError={(event) => {
                event.currentTarget.style.opacity = "0";
              }}
            />
            <div className="fm-banner-overlay" aria-hidden />
            <div className="fm-banner-content">
              <span className="fm-banner-label">Flexa Market</span>
              <h2>
                {slide.title}
                {slide.subtitle ? <span>{slide.subtitle}</span> : null}
              </h2>
              {slide.description ? <p>{slide.description}</p> : null}
              {slide.source === "seller" && slide.priceLabel ? (
                <p className="fm-banner-price">{slide.priceLabel}</p>
              ) : null}
              <button
                type="button"
                className="fm-shop-button"
                tabIndex={active ? 0 : -1}
                data-testid={active ? "market-hero-cta" : undefined}
                onClick={() => onNavigate(slide.targetUrl)}
              >
                {slide.buttonLabel}
                <ChevronRight size={15} />
              </button>
            </div>
          </article>
        );
      })}

      {count > 1 && (
        <>
          <button
            type="button"
            className="fm-arrow previous"
            aria-label={t("home.previousSlide", { defaultValue: "Previous slide" })}
            data-testid="market-hero-prev"
            onClick={() => goToSlide(activeIndex - 1)}
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            className="fm-arrow next"
            aria-label={t("home.nextSlide", { defaultValue: "Next slide" })}
            data-testid="market-hero-next"
            onClick={() => goToSlide(activeIndex + 1)}
          >
            <ChevronRight size={20} />
          </button>

          <div className="fm-pagination" data-testid="market-hero-pagination">
            {slides.map((slide, position) => (
              <button
                type="button"
                key={slide.id}
                className={position === activeIndex ? "active" : ""}
                aria-label={`${t("home.slide", { defaultValue: "Slide" })} ${position + 1}`}
                aria-current={position === activeIndex ? "true" : undefined}
                onClick={() => goToSlide(position)}
              />
            ))}
          </div>

          {!reducedMotion && (
            <button
              type="button"
              className="fm-pause"
              aria-label={
                paused
                  ? t("home.playCarousel", { defaultValue: "Play carousel" })
                  : t("home.pauseCarousel", { defaultValue: "Pause carousel" })
              }
              aria-pressed={paused}
              data-testid="market-hero-pause"
              onClick={(event) => {
                const nextPaused = !paused;
                setPaused(nextPaused);
                // Blur after Play so autoplay is not blocked by focus-capture pause.
                if (!nextPaused) {
                  setFocused(false);
                  (event.currentTarget as HTMLButtonElement).blur();
                }
                setTimerVersion((value) => value + 1);
              }}
            >
              {paused ? <Play size={14} /> : <Pause size={14} />}
            </button>
          )}
        </>
      )}
    </section>
  );
}
