import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesShell } from "@/components/services/ServicesShell";
import { ServicesCategoryCard } from "@/components/services/ServicesCategoryCard";
import { SERVICES_PRIMARY_CATEGORIES } from "@/lib/servicesCategoriesCatalog";

function CategoriesBody() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl bg-[hsl(152,18%,14%)] px-4 py-5 text-white sm:px-5">
        <div className="relative z-10 max-w-[70%]">
          <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
            {t("services.allCategoriesTitle", { defaultValue: "All Services Categories" })}
          </h2>
          <p className="mt-1 text-sm text-white/75">
            {t("services.allCategoriesSubtitle", {
              defaultValue: "Explore all local trades and pro services.",
            })}
          </p>
        </div>
        <img
          src="https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=600&q=80"
          alt=""
          className="pointer-events-none absolute -right-2 -top-4 h-28 w-28 rounded-2xl object-cover opacity-90 shadow-lg sm:h-32 sm:w-32"
        />
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5">
        {SERVICES_PRIMARY_CATEGORIES.map((tile) => (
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
          defaultValue: "Explore all local trades and pro services.",
        })}
      >
        <CategoriesBody />
      </ServicesShell>
    </ServicesPageGate>
  );
}
