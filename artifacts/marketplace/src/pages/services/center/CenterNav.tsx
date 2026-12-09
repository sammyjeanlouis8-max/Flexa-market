import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

const LINKS = [
  { path: "", key: "centerOverview", fallback: "Overview" },
  { path: "/services", key: "centerServices", fallback: "Add service", emphasize: true },
  { path: "/quotes", key: "centerQuotes", fallback: "Quotes" },
  { path: "/staff", key: "centerStaff", fallback: "Staff" },
  { path: "/calendar", key: "centerCalendar", fallback: "Calendar" },
  { path: "/portfolio", key: "centerPortfolio", fallback: "Portfolio" },
  { path: "/revenue", key: "centerRevenue", fallback: "Revenue" },
  { path: "/reviews", key: "centerReviews", fallback: "Reviews" },
  { path: "/settings", key: "centerSettings", fallback: "Settings" },
] as const;

export function CenterNav({ businessId }: { businessId: number }) {
  const { t } = useTranslation();
  const [location] = useLocation();
  const base = `/services/center/${businessId}`;

  return (
    <nav className="mb-4 flex gap-1 overflow-x-auto pb-1" aria-label="Services Center">
      {LINKS.map((link) => {
        const href = `${base}${link.path}`;
        const active =
          link.path === ""
            ? location === base || location === `${base}/`
            : location.startsWith(href);
        return (
          <Link
            key={link.path}
            href={href}
            className={cn(
              "shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold",
              active
                ? "bg-[hsl(152,45%,38%)] text-white"
                : "border border-[hsl(152,20%,88%)] bg-white text-[hsl(152,20%,30%)]",
              "emphasize" in link && link.emphasize && !active
                ? "border-[hsl(152,45%,38%)] text-[hsl(152,45%,32%)] ring-1 ring-[hsl(152,45%,70%)]"
                : null,
            )}
            data-testid={link.path === "/services" ? "services-center-add-service" : undefined}
          >
            {t(`services.${link.key}`, { defaultValue: link.fallback })}
          </Link>
        );
      })}
    </nav>
  );
}

export function useCenterBusinessId(paramId?: string): number | null {
  const n = Number(paramId);
  return Number.isFinite(n) ? n : null;
}
