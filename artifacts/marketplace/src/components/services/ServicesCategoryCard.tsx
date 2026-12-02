import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Droplets,
  Home,
  KeyRound,
  Layers,
  Monitor,
  MoreHorizontal,
  Paintbrush,
  Settings,
  Smartphone,
  Sparkles,
  Sun,
  Truck,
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
};

export function ServicesCategoryCard({
  href,
  labelKey,
  fallback,
  photo: _photo,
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
  return (
    <Link
      href={href}
      className={cn(
        "group flex flex-col items-center gap-2 rounded-2xl bg-white p-3 text-center shadow-[0_4px_14px_rgba(15,40,30,0.06)] ring-1 ring-[hsl(152,25%,90%)] transition hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(15,40,30,0.1)]",
        className,
      )}
      data-testid={`services-category-${href.replace(/\W+/g, "-")}`}
    >
      <span
        className="flex h-14 w-14 items-center justify-center rounded-2xl"
        style={{ backgroundColor: `${color}1A`, color }}
      >
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <span className="line-clamp-2 text-[11px] font-bold leading-tight text-[hsl(152,25%,16%)] sm:text-xs">
        {t(labelKey, { defaultValue: fallback })}
      </span>
    </Link>
  );
}

export default ServicesCategoryCard;
