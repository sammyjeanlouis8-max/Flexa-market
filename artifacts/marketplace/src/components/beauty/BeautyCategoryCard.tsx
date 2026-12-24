import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Car,
  Eye,
  Flower2,
  Gem,
  Heart,
  Paintbrush,
  Scissors,
  Sparkles,
  UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS: Record<string, typeof Scissors> = {
  scissors: Scissors,
  barber: Scissors,
  nail: Gem,
  makeup: Paintbrush,
  braids: Sparkles,
  spa: Flower2,
  lashes: Eye,
  skin: Flower2,
  wig: UserRound,
  bridal: Heart,
  wax: Sparkles,
  mobile: Car,
};

export function BeautyCategoryCard({
  href,
  labelKey,
  fallback,
  photo,
  icon = "scissors",
  className,
}: {
  href: string;
  labelKey: string;
  fallback: string;
  photo: string;
  icon?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const Icon = ICONS[icon] || Scissors;
  return (
    <Link
      href={href}
      className={cn(
        "group block overflow-hidden rounded-2xl border border-[hsl(350,20%,90%)] bg-white shadow-[0_4px_14px_rgba(40,20,30,0.06)]",
        className,
      )}
      data-testid={`beauty-category-${href.replace(/\W+/g, "-")}`}
    >
      <div className="relative flex h-[120px] w-full items-center justify-center overflow-hidden bg-[hsl(350,30%,94%)] md:h-[150px] lg:h-[200px]">
        <Icon className="h-10 w-10 text-[hsl(350,28%,66%)]" aria-hidden />
        <img
          src={photo}
          alt=""
          className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
          onLoad={(e) => { e.currentTarget.style.visibility = "visible"; }}
          style={{ objectFit: "cover" }}
          loading="lazy"
        />
      </div>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <Icon className="h-3.5 w-3.5 shrink-0 text-[hsl(350,45%,38%)]" aria-hidden />
        <span className="truncate text-[13px] font-semibold tracking-tight text-[hsl(350,18%,16%)] lg:text-[15px]">
          {t(labelKey, { defaultValue: fallback })}
        </span>
      </div>
    </Link>
  );
}

export default BeautyCategoryCard;
