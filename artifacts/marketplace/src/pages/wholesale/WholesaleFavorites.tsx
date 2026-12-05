import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";

export default function WholesaleFavorites() {
  const { t } = useTranslation();
  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.favoritesTitle", { defaultValue: "Saved wholesale" })}
        subtitle={t("wholesale.favoritesSubtitle", { defaultValue: "Products you saved to chat about later." })}
      >
        <WholesaleEmpty
          title={t("wholesale.favoritesEmpty", { defaultValue: "No saved products" })}
          body={t("wholesale.favoritesEmptyBody", {
            defaultValue: "Save bulk listings while you browse. Demo favorites are not shown.",
          })}
          action={<Link href="/wholesale" className="text-sm font-semibold underline">Catalog</Link>}
        />
      </WholesaleShell>
    </WholesalePageGate>
  );
}
