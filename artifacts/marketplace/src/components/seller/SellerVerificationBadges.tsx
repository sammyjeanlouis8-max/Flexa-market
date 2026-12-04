import { useTranslation } from "react-i18next";
import type { SellerBadges } from "@/lib/sellerVerificationApi";

type Props = {
  badges: Partial<SellerBadges> | null | undefined;
  compact?: boolean;
};

const ITEMS: Array<{ key: keyof SellerBadges; labelKey: string; fallback: string }> = [
  { key: "identityVerified", labelKey: "sellerVerification.badgeIdentity", fallback: "Identity Verified" },
  { key: "businessVerified", labelKey: "sellerVerification.badgeBusiness", fallback: "Business Verified" },
  { key: "warehouseVerified", labelKey: "sellerVerification.badgeWarehouse", fallback: "Warehouse Verified" },
  { key: "storeVerified", labelKey: "sellerVerification.badgeStore", fallback: "Store Verified" },
  { key: "providerVerified", labelKey: "sellerVerification.badgeProvider", fallback: "Provider Verified" },
];

export function SellerVerificationBadges({ badges, compact }: Props) {
  const { t } = useTranslation();
  if (!badges) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${compact ? "" : "mt-2"}`}>
      {ITEMS.map((item) => {
        const on = !!badges[item.key];
        if (!on && compact) return null;
        return (
          <span
            key={item.key}
            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide ${
              on
                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                : "bg-muted text-muted-foreground border border-transparent"
            }`}
          >
            {on ? "✓ " : ""}
            {t(item.labelKey, { defaultValue: item.fallback })}
          </span>
        );
      })}
    </div>
  );
}
