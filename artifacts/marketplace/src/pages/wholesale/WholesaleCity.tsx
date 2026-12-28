import { useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesaleLiveProductsPage } from "@/pages/wholesale/WholesaleLiveProducts";
import { guestShoppingCountry } from "@/lib/wholesaleApi";

export default function WholesaleCity() {
  const { t } = useTranslation();
  const [, params] = useRoute("/wholesale/city/:city");
  const cityName = decodeURIComponent(String(params?.city || "")).trim();
  const country = guestShoppingCountry();

  return (
    <WholesaleLiveProductsPage
      title={cityName || t("wholesale.cityTitle", { defaultValue: "City products" })}
      subtitle={
        country
          ? t("wholesale.citySubtitleLive", {
              defaultValue: "{{city}} · verified depot stock in {{country}}",
              city: cityName || "—",
              country,
            })
          : t("wholesale.citySubtitle", {
              defaultValue: "Verified warehouse stock for this city",
            })
      }
      city={cityName || undefined}
      country={country || undefined}
      emptyTitle={t("wholesale.cityEmptyTitle", {
        defaultValue: "No products in this city yet",
      })}
      emptyBody={t("wholesale.cityEmptyBody", {
        defaultValue: "City pages list live products from verified warehouses only.",
      })}
    />
  );
}
