import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesShell } from "@/components/services/ServicesShell";
import { ServicesCategoryCard } from "@/components/services/ServicesCategoryCard";
import {
  SERVICES_DIGITAL_CATEGORIES,
  SERVICES_DIGITAL_COVER,
  SERVICES_LOCAL_CATEGORIES,
  SERVICES_LOCAL_COVER,
  SERVICES_PRIMARY_CATEGORIES,
  type ServicesDomain,
} from "@/lib/servicesCategoriesCatalog";

function CategoriesBody() {
  const { t } = useTranslation();
  const search = useSearch();
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const domainParam = params.get("domain");
  const domain: ServicesDomain | "all" =
    domainParam === "local" || domainParam === "digital" ? domainParam : "all";

  const tiles =
    domain === "local"
      ? SERVICES_LOCAL_CATEGORIES
      : domain === "digital"
        ? SERVICES_DIGITAL_CATEGORIES
        : SERVICES_PRIMARY_CATEGORIES;

  const title =
    domain === "local"
      ? t("services.localServices", { defaultValue: "Local Services" })
      : domain === "digital"
        ? t("services.digitalServices", { defaultValue: "Digital Services" })
        : t("services.allCategoriesTitle", { defaultValue: "All Services Categories" });

  const subtitle =
    domain === "local"
      ? t("services.localServicesSubtitle", {
          defaultValue: "Home, repair, installation, maintenance.",
        })
      : domain === "digital"
        ? t("services.digitalServicesSubtitle", {
            defaultValue: "Design, programming, marketing, video.",
          })
        : t("services.allCategoriesSubtitle", {
            defaultValue: "Explore local trades and remote digital services.",
          });

  const cover = domain === "digital" ? SERVICES_DIGITAL_COVER : SERVICES_LOCAL_COVER;

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl bg-[hsl(152,18%,14%)] text-white">
        <img
          src={cover}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-35"
          width={1000}
          height={560}
        />
        <div className="relative z-10 max-w-[75%] px-4 py-5 sm:px-5">
          <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">{title}</h2>
          <p className="mt-1 text-sm text-white/85">{subtitle}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", t("services.allDomains", { defaultValue: "All" })],
            ["local", t("services.localServices", { defaultValue: "Local" })],
            ["digital", t("services.digitalServices", { defaultValue: "Digital" })],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={key === "all" ? "/services/categories" : `/services/categories?domain=${key}`}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${
              domain === key
                ? "bg-[#0F5C3A] text-white"
                : "bg-white text-[hsl(152,30%,28%)] ring-1 ring-[hsl(152,20%,88%)]"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5">
        {tiles.map((tile) => (
          <ServicesCategoryCard
            key={tile.slug}
            href={tile.href}
            labelKey={tile.labelKey}
            fallback={tile.slug}
            photo={tile.photo}
            icon={tile.icon}
            color={tile.color}
          />
        ))}
      </div>

      <p className="text-center text-[11px] text-muted-foreground">
        {t("services.illustrativePhotosNotice", {
          defaultValue:
            "Category photographs are illustrative and do not depict registered providers.",
        })}
      </p>

      <p className="text-center text-xs text-[hsl(152,10%,42%)]">
        <Link href="/services" className="font-semibold text-[hsl(152,45%,38%)]">
          {t("services.backHome", { defaultValue: "Back to Flexa Services" })}
        </Link>
      </p>
    </div>
  );
}

export default function ServicesCategoriesPage() {
  const { t } = useTranslation();
  return (
    <ServicesPageGate>
      <ServicesShell
        title={t("services.allCategoriesTitle", { defaultValue: "All Services Categories" })}
        subtitle={t("services.allCategoriesSubtitle", {
          defaultValue: "Explore local trades and remote digital services.",
        })}
      >
        <CategoriesBody />
      </ServicesShell>
    </ServicesPageGate>
  );
}
