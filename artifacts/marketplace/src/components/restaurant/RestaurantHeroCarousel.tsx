import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import "./restaurant-hero-carousel.css";

export interface RestaurantSlide {
  id: string;
  imageUrl: string;
  title: string;
  subtitle: string;
  description: string;
  primaryLabel: string;
  secondaryLabel: string;
  primaryRoute: string;
  secondaryRoute: string;
}

interface Props {
  slides: RestaurantSlide[];
  onNavigate: (route: string) => void;
  t: (key: string, options?: { defaultValue?: string }) => string;
}

export default function RestaurantHeroCarousel({ slides, onNavigate, t }: Props) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const [timerVersion, setTimerVersion] = useState(0);

  const count = slides.length;
  const safeIndex = count ? activeIndex % count : 0;

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const update = () => setPageHidden(document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (paused || hovered || focused || reducedMotion || pageHidden || count <= 1) {
      return;
    }
    const timer = window.setTimeout(() => {
      setActiveIndex((current) => (current + 1) % count);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [activeIndex, paused, hovered, focused, reducedMotion, pageHidden, count, timerVersion]);

  useEffect(() => {
    if (count <= 1) return;
    const nextIndex = (safeIndex + 1) % count;
    const image = new Image();
    image.src = slides[nextIndex].imageUrl;
  }, [safeIndex, count, slides]);

  function goToSlide(index: number) {
    if (!count) return;
    setActiveIndex(((index % count) + count) % count);
    setTimerVersion((current) => current + 1);
  }

  function nextSlide() {
    goToSlide(safeIndex + 1);
  }

  function previousSlide() {
    goToSlide(safeIndex - 1);
  }

  if (!count) return null;

  return (
    <section
      className="fr-carousel"
      data-testid="restaurant-hero-carousel"
      aria-label={t("restaurant.restaurantPromotions", { defaultValue: "Restaurant promotions" })}
      aria-roledescription="carousel"
      tabIndex={0}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") {
          event.preventDefault();
          nextSlide();
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          previousSlide();
        }
      }}
    >
      {slides.map((slide, index) => {
        const active = index === safeIndex;
        return (
          <div
            key={slide.id}
            className={`fr-carousel-slide ${active ? "active" : ""}`}
            aria-hidden={!active}
            aria-roledescription="slide"
            aria-label={`${index + 1} / ${count}`}
          >
            <img
              className="fr-carousel-image"
              src={slide.imageUrl}
              alt=""
              loading={index === 0 ? "eager" : "lazy"}
              decoding="async"
              {...(index === 0 ? { fetchPriority: "high" as const } : {})}
            />
            <div className="fr-carousel-overlay" aria-hidden />
            <div className="fr-carousel-content">
              <h2>
                {slide.title}
                <br />
                <span>{slide.subtitle}</span>
              </h2>
              <p>{slide.description}</p>
              <div className="fr-carousel-actions">
                <button
                  type="button"
                  className="fr-carousel-primary"
                  tabIndex={active ? 0 : -1}
                  data-testid={active ? "restaurant-hero-cta" : undefined}
                  onClick={() => onNavigate(slide.primaryRoute)}
                >
                  {slide.primaryLabel}
                  <ChevronRight size={16} />
                </button>
                <button
                  type="button"
                  className="fr-carousel-secondary"
                  tabIndex={active ? 0 : -1}
                  data-testid={active ? "restaurant-hero-cta-secondary" : undefined}
                  onClick={() => onNavigate(slide.secondaryRoute)}
                >
                  {slide.secondaryLabel}
                </button>
              </div>
            </div>
          </div>
        );
      })}

      {count > 1 && (
        <>
          <button
            type="button"
            className="fr-carousel-arrow previous"
            aria-label={t("restaurant.previousSlide", { defaultValue: "Previous slide" })}
            onClick={previousSlide}
            data-testid="restaurant-hero-prev"
          >
            <ChevronLeft size={21} />
          </button>
          <button
            type="button"
            className="fr-carousel-arrow next"
            aria-label={t("restaurant.nextSlide", { defaultValue: "Next slide" })}
            onClick={nextSlide}
            data-testid="restaurant-hero-next"
          >
            <ChevronRight size={21} />
          </button>

          <div className="fr-carousel-indicators" data-testid="restaurant-hero-indicators">
            {slides.map((slide, index) => (
              <button
                type="button"
                key={slide.id}
                className={index === safeIndex ? "active" : ""}
                aria-label={`${t("restaurant.slide", { defaultValue: "Slide" })} ${index + 1}`}
                aria-current={index === safeIndex ? "true" : undefined}
                onClick={() => goToSlide(index)}
              />
            ))}
          </div>

          {!reducedMotion && (
            <button
              type="button"
              className="fr-carousel-pause"
              aria-label={
                paused
                  ? t("restaurant.playCarousel", { defaultValue: "Play carousel" })
                  : t("restaurant.pauseCarousel", { defaultValue: "Pause carousel" })
              }
              aria-pressed={paused}
              onClick={() => setPaused((current) => !current)}
              data-testid="restaurant-hero-pause"
            >
              {paused ? <Play size={14} /> : <Pause size={14} />}
            </button>
          )}
        </>
      )}
    </section>
  );
}
