import { useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Aperture,
  Cpu,
  Droplets,
  Film,
  Globe,
  Headphones,
  Home,
  KeyRound,
  Layers,
  LifeBuoy,
  Mic,
  Monitor,
  MoreHorizontal,
  Music,
  Paintbrush,
  PenTool,
  Search,
  Settings,
  Share2,
  Smartphone,
  Sparkles,
  Sun,
  TrendingUp,
  Truck,
  Type,
  Wind,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** Lucide icons for services category tiles (stable subset). */
const ICONS: Record<string, LucideIcon> = {
  droplet: Droplets,
  zap: Zap,
  tool: Wrench,
  wrench: Wrench,
  "hard-hat": Home,
  layers: Layers,
  hammer: Wrench,
  paintbrush: Paintbrush,
  sparkles: Sparkles,
  settings: Settings,
  wind: Wind,
  leaf: Sun,
  truck: Truck,
  flame: Zap,
  monitor: Monitor,
  smartphone: Smartphone,
  key: KeyRound,
  home: Home,
  bug: AlertTriangle,
  "more-horizontal": MoreHorizontal,
  "pen-tool": PenTool,
  aperture: Aperture,
  globe: Globe,
  film: Film,
  "trending-up": TrendingUp,
  "share-2": Share2,
  type: Type,
  mic: Mic,
  music: Music,
  "edit-3": PenTool,
  headphones: Headphones,
  search: Search,
  cpu: Cpu,
  "life-buoy": LifeBuoy,
};

export function ServicesCategoryCard({
  href,
  labelKey,
  fallback,
  photo,
  icon = "wrench",
  color = "#0F5C3A",
  className,
}: {
  href: string;
  labelKey: string;
  fallback: string;
  photo?: string;
  icon?: string;
  color?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const Icon = ICONS[icon] || Wrench;
  const [imgFailed, setImgFailed] = useState(false);
  const showPhoto = Boolean(photo) && !imgFailed;

  return (
    <Link
      href={href}
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl bg-white text-left shadow-[0_4px_14px_rgba(15,40,30,0.08)] ring-1 ring-[hsl(152,25%,90%)] transition hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(15,40,30,0.12)]",
        className,
      )}
      data-testid={`services-category-${href.replace(/\W+/g, "-")}`}
    >
      <span className="relative block h-[120px] w-full overflow-hidden bg-[hsl(152,20%,94%)] md:h-[150px] lg:h-[190px]">
        {showPhoto ? (
          <img
            src={photo}
            alt=""
            width={320}
            height={240}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span
            className="flex h-full w-full items-center justify-center"
            style={{ backgroundColor: `${color}1A`, color }}
            aria-hidden
          >
            <Icon className="h-8 w-8" />
          </span>
        )}
      </span>
      <span className="flex items-center gap-2 px-2.5 py-2.5">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: `${color}1A`, color }}
          aria-hidden
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="line-clamp-2 text-[11px] font-bold leading-tight text-[hsl(152,25%,16%)] sm:text-xs">
          {t(labelKey, { defaultValue: fallback })}
        </span>
      </span>
    </Link>
  );
}

export default ServicesCategoryCard;
