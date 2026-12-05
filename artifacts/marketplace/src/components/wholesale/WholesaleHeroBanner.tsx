import { Handshake, Tag, Warehouse } from "lucide-react";
import { useTranslation } from "react-i18next";

const HERO_SRC = "/wholesale/hero-warehouse.jpg";

/**
 * Premium Flexa Wholesale cover — responsive image + dynamic copy.
 * Not a screenshot of the full app; independent asset under /public/wholesale.
 */
export function WholesaleHeroBanner() {
  const { t } = useTranslation();

  return (
    <section
      className="relative mb-4 overflow-hidden rounded-2xl border border-[hsl(152,30%,22%)]/15 shadow-sm"
      data-testid="wholesale-hero-banner"
      aria-label={t("nav.flexaWholesale", { defaultValue: "Flexa Wholesale" })}
    >
      <div className="relative aspect-[16/9] min-h-[168px] w-full sm:aspect-[21/9] sm:min-h-[200px]">
        <img
          src={HERO_SRC}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          loading="eager"
          decoding="async"
          fetchPriority="high"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[hsl(152,55%,12%)]/88 via-[hsl(152,50%,16%)]/55 to-[hsl(152,45%,18%)]/25"
          aria-hidden
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[hsl(152,55%,10%)]/70 via-transparent to-transparent" aria-hidden />

        <div className="relative z-[1] flex h-full flex-col justify-end gap-3 p-4 sm:justify-center sm:p-6 sm:pl-7">
          <div className="max-w-md">
            <h2 className="text-[22px] font-extrabold leading-tight tracking-tight text-white sm:text-[28px]">
              Flexa{" "}
              <span className="text-[hsl(48,96%,62%)]">Wholesale</span>
            </h2>
            <p className="mt-1 text-[13px] font-medium text-white/90 sm:text-[15px]">
              {t("wholesale.heroSubtitle", {
                defaultValue: "Buy in Bulk. Connect with Suppliers.",
              })}
            </p>
          </div>

          <ul className="flex flex-wrap gap-3 sm:gap-4" aria-label="Wholesale benefits">
            {[
              { icon: Tag, label: t("wholesale.heroBulk", { defaultValue: "Bulk Deals" }) },
              { icon: Warehouse, label: t("wholesale.heroWarehouses", { defaultValue: "Warehouses" }) },
              { icon: Handshake, label: t("wholesale.heroB2b", { defaultValue: "B2B Trade" }) },
            ].map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25 backdrop-blur-sm">
                  <Icon className="h-3.5 w-3.5 text-white" aria-hidden />
                </span>
                <span className="text-[11px] font-bold text-white/95 sm:text-[12px]">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
