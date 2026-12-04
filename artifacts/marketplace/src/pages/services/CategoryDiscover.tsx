import ServicesDiscover from "@/pages/services/Discover";
import { useTranslation } from "react-i18next";
import { useRoute, Redirect } from "wouter";
import { servicesCategoryBySlug } from "@/lib/servicesCategoriesCatalog";

/** Dynamic /services/c/:slug for all 20 primary categories. */
export function ServicesCategoryBySlugPage() {
  const { t } = useTranslation();
  const [, params] = useRoute("/services/c/:slug");
  const slug = String(params?.slug || "").trim();
  const cat = servicesCategoryBySlug(slug);
  const title = cat
    ? t(cat.labelKey, { defaultValue: cat.slug })
    : t("services.discoverTitle", { defaultValue: "Discover" });
  const subtitle = cat?.mobileDelivery
    ? t("services.mobileBannerBody", {
        defaultValue: "Professionals who come to you — home and on-the-go.",
      })
    : t("services.discoverSubtitle");

  return (
    <ServicesDiscover
      initialCategorySlug={cat?.slug}
      title={title}
      subtitle={subtitle}
    />
  );
}

/** Legacy beauty aliases → hub. */
export function ServicesStudioRedirectPage() {
  return <Redirect to="/services" />;
}

export function ServicesBarbershopRedirectPage() {
  return <Redirect to="/services" />;
}

export default ServicesCategoryBySlugPage;
