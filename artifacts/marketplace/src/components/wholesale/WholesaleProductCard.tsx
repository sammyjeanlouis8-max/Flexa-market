import { catalogText } from "../../../../../lib/wholesale/catalog";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { BadgeCheck, MapPin, MessageCircle, Package, Search, Warehouse } from "lucide-react";
import { formatMoney, priceForQty, type WholesaleProduct } from "@/lib/wholesaleApi";
import { ALIBABA } from "@/lib/alibabaWholesaleTheme";
import { cn } from "@/lib/utils";

function availabilityLabel(
  product: WholesaleProduct,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string | null {
  if (product.stockVisible === false || product.stockQuantity == null || !Number.isFinite(product.stockQuantity)) {
    return null;
  }
  if (product.stockQuantity <= 0) {
    return t("wholesale.stockEmpty");
  }
  if (product.stockQuantity < product.minOrderQty) {
    return t("wholesale.stockBelowMinimum");
  }
  return `${product.stockQuantity} ${t("wholesale.wholesale_socialInStock").toLowerCase()}`;
}

export function WholesaleProductCard({
  product,
  onOpen,
  className,
  compact = false,
  store = false,
  home = false,
}: {
  product: WholesaleProduct;
  onOpen?: () => void;
  className?: string;
  compact?: boolean;
  store?: boolean;
  home?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const rawUnit = product.wholesaleUnitType || "";
  const unit = catalogText(i18n.language)(rawUnit);
  const img = product.images?.[0];
  const place = [product.warehouseCity || product.city, product.country].filter(Boolean).join(", ");
  const supplier = product.sellerName || t("wholesale.sellerFallback", { defaultValue: "Supplier" });
  const depot = product.warehouseName || product.warehouse?.name;
  const avail = home ? null : availabilityLabel(product, t);
  const href = `/wholesale/products/${product.id}`;
  const verified = product.warehouse?.verificationStatus === "verified";

  const body = (
    <>
      <div
        className={cn(
          "relative w-full bg-[#F5F5F5]",
          compact ? "aspect-square" : "aspect-[4/3] max-h-[220px]",
        )}
      >
        {img ? (
          <img src={img} alt="" className={store || home ? "h-full w-full bg-white object-contain" : "h-full w-full object-cover"} loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center text-[#BBB]">
            <Package className="h-8 w-8" />
          </div>
        )}
        {!store && !home && <>
        <span className="absolute bottom-2 left-2 flex h-5 w-5 items-center justify-center rounded-full bg-black/45 text-white">
          <Search className="h-3 w-3" />
        </span>
        <span
          className="absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"
          style={{ background: ALIBABA.orange }}
        >
          {t("wholesale.bulkBadge", { defaultValue: "Wholesale" })}
        </span>
        {verified ? (
          <span
            className="absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-md bg-white/95 px-1.5 py-0.5 text-[10px] font-bold"
            style={{ color: ALIBABA.verified }}
          >
            <BadgeCheck className="h-3 w-3" />
            Verified
          </span>
        ) : null}
        </>}
      </div>
      <div className={cn("space-y-1", compact ? "p-2" : "p-2.5")}>
        <p className="line-clamp-2 min-h-[2.75em] break-words text-sm font-semibold leading-snug text-slate-900">
          {product.title}
        </p>
        {product.reviewStatus === "under_review" ? (
          <p className="text-[11px] font-semibold text-[#B45309]">
            {t("wholesale.underReview", { defaultValue: "Under review" })}
          </p>
        ) : null}
        <p className="break-words text-base font-semibold text-[#005C40] sm:text-lg">
          {formatMoney(priceForQty(product,product.minOrderQty), product.currency)}
          {compact && !home && <span className="text-xs font-medium text-slate-600"> / {unit}</span>}
        </p>
        {!home && (
          <p className="text-xs text-slate-600">
            {t("wholesale.minOrder")}. {product.minOrderQty} × {unit}
          </p>
        )}
        {!store && !home && <>
        <p className="flex items-center gap-1 text-[10px] text-[#8C8C8C] sm:text-[11px]">
          <Warehouse className="h-3 w-3 shrink-0" />
          <span className="truncate">
            {supplier}
            {depot ? ` · ${depot}` : ""}
          </span>
        </p>
        {place ? (
          <p className="flex items-center gap-1 text-[10px] text-[#8C8C8C] sm:text-[11px]">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{place}</span>
          </p>
        ) : null}
        </>}
        {avail ? (
          <p
            className={cn(
              "text-xs font-semibold",
              product.stockQuantity != null && product.stockQuantity <= 0
                ? "text-red-600"
                : product.stockQuantity != null && product.stockQuantity < product.minOrderQty
                  ? "text-amber-800"
                  : "text-[#005C40]",
            )}
          >
            {avail}
          </p>
        ) : null}
        {!compact ? (
          <span
            className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold"
            style={{ color: ALIBABA.orange }}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            {t("wholesale.chatSeller", { defaultValue: "Chat seller" })}
          </span>
        ) : null}
      </div>
    </>
  );

  if (onOpen) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:border-[#8AC9B1]",
          className,
        )}
        data-testid={`wholesale-product-${product.id}`}
      >
        {body}
      </button>
    );
  }

  return (
    <Link
      href={href}
      className={cn(
        home && "dark:bg-slate-900 dark:border-slate-700 dark:[&_p:first-child]:text-slate-100 dark:[&_p:last-child]:text-emerald-300",
        store && "dark:bg-slate-900 dark:border-slate-700 dark:[&_p]:text-slate-200 dark:[&_span]:text-slate-300",
        "block h-full w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-[#8AC9B1]",
        className,
      )}
      data-testid={`wholesale-product-${product.id}`}
    >
      {body}
    </Link>
  );
}
