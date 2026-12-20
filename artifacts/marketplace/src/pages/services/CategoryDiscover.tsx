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
  if (cat?.domain === "digital") return <Redirect to={`/services/digital?category=${encodeURIComponent(cat.slug)}`} />;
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

/** Legacy beauty aliases → Séduire Beauty (not Flexa Services). */
export function ServicesStudioRedirectPage() {
  return <Redirect to="/beauty" />;
}

export function ServicesBarbershopRedirectPage() {
  return <Redirect to="/beauty/barbershop" />;
}

export default ServicesCategoryBySlugPage;
