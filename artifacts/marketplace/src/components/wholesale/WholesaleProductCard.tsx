import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { BadgeCheck, MapPin, MessageCircle, Package, Warehouse } from "lucide-react";
import { formatMoney, type WholesaleProduct } from "@/lib/wholesaleApi";
import { cn } from "@/lib/utils";

function availabilityLabel(
  product: WholesaleProduct,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string | null {
  if (product.stockVisible === false || product.stockQuantity == null) {
    return t("wholesale.availabilityAsk", { defaultValue: "Ask seller for availability" });
  }
  if (product.stockQuantity <= 0) {
    return t("wholesale.outOfStock", { defaultValue: "Out of stock" });
  }
  return t("wholesale.inStock", {
    defaultValue: "In stock · {{qty}}",
    qty: product.stockQuantity,
  });
}

export function WholesaleProductCard({
  product,
  onOpen,
  className,
  compact = false,
}: {
  product: WholesaleProduct;
  onOpen?: () => void;
  className?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const img = product.images?.[0];
  const place = [product.warehouseCity || product.city, product.country].filter(Boolean).join(", ");
  const supplier = product.sellerName || t("wholesale.sellerFallback", { defaultValue: "Supplier" });
  const depot = product.warehouseName || product.warehouse?.name;
  const avail = availabilityLabel(product, t);
  const href = `/wholesale/products/${product.id}`;
  const verified = product.warehouse?.verificationStatus === "verified";

  const body = (
    <>
      <div className={cn("relative bg-[#F8FAFC] dark:bg-[hsl(152,18%,18%)]", compact ? "aspect-square" : "aspect-[4/3]")}>
        {img ? (
          <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center text-[hsl(152,35%,40%)]">
            <Package className="h-8 w-8" />
          </div>
        )}
        <span className="absolute left-2 top-2 rounded-md bg-[#105D33] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
          {t("wholesale.bulkBadge", { defaultValue: "Wholesale" })}
        </span>
        {verified ? (
          <span className="absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-md bg-white/95 px-1.5 py-0.5 text-[10px] font-bold text-[#105D33]">
            <BadgeCheck className="h-3 w-3" />
            Verified
          </span>
        ) : null}
      </div>
      <div className={cn("space-y-1", compact ? "p-2" : "p-2.5")}>
        <p className="line-clamp-2 text-[12px] font-semibold leading-snug text-foreground sm:text-[13px]">
          {product.title}
        </p>
        <p className="text-[13px] font-extrabold text-[#105D33] sm:text-[14px]">
          {formatMoney(product.unitPrice, product.currency)}
          <span className="ml-1 text-[10px] font-medium text-muted-foreground">
            / {product.wholesaleUnitType}
          </span>
        </p>
        <p className="text-[10px] text-muted-foreground sm:text-[11px]">
          {t("wholesale.minOrder", { defaultValue: "Min" })} {product.minOrderQty}{" "}
          {product.wholesaleUnitType}
          {product.minOrderQty === 1 ? "" : "s"}
        </p>
        <p className="flex items-center gap-1 text-[10px] text-muted-foreground sm:text-[11px]">
          <Warehouse className="h-3 w-3 shrink-0" />
          <span className="truncate">
            {supplier}
            {depot ? ` · ${depot}` : ""}
          </span>
        </p>
        {place ? (
          <p className="flex items-center gap-1 text-[10px] text-muted-foreground sm:text-[11px]">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{place}</span>
          </p>
        ) : null}
        {avail ? (
          <p
            className={cn(
              "text-[10px] font-semibold",
              product.stockQuantity != null && product.stockQuantity <= 0
                ? "text-red-600"
                : "text-[#105D33]",
            )}
          >
            {avail}
          </p>
        ) : null}
        <span className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded-md border border-[#105D33]/30 bg-[#ECFDF5] px-2 py-1.5 text-[11px] font-bold text-[#105D33]">
          <MessageCircle className="h-3 w-3" />
          Contact Supplier
        </span>
      </div>
    </>
  );

  if (onOpen) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "overflow-hidden rounded-xl border border-border/80 bg-white text-left shadow-sm",
          "transition hover:border-[#105D33]/35 hover:shadow-md active:scale-[0.99] dark:bg-[hsl(152,16%,12%)]",
          className,
        )}
        data-testid={`wholesale-card-${product.id}`}
      >
        {body}
      </button>
    );
  }

  return (
    <Link
      href={href}
      className={cn(
        "block overflow-hidden rounded-xl border border-border/80 bg-white text-left shadow-sm",
        "transition hover:border-[#105D33]/35 hover:shadow-md active:scale-[0.99] dark:bg-[hsl(152,16%,12%)]",
        className,
      )}
      data-testid={`wholesale-card-${product.id}`}
    >
      {body}
    </Link>
  );
}
