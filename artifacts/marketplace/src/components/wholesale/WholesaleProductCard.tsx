import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { MapPin, Package, Warehouse } from "lucide-react";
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
}: {
  product: WholesaleProduct;
  onOpen?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const img = product.images?.[0];
  const place = [product.warehouseCity || product.city, product.country].filter(Boolean).join(", ");
  const supplier = product.sellerName || t("wholesale.sellerFallback", { defaultValue: "Supplier" });
  const depot = product.warehouseName || product.warehouse?.name;
  const avail = availabilityLabel(product, t);
  const href = `/wholesale/products/${product.id}`;

  const body = (
    <>
      <div className="relative aspect-[4/3] bg-[hsl(152,20%,92%)] dark:bg-[hsl(152,18%,18%)]">
        {img ? (
          <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center text-[hsl(152,35%,40%)]">
            <Package className="h-8 w-8" />
          </div>
        )}
        <span className="absolute left-2 top-2 rounded-md bg-[hsl(152,55%,16%)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
          {t("wholesale.bulkBadge", { defaultValue: "Wholesale" })}
        </span>
      </div>
      <div className="space-y-1 p-2.5">
        <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-foreground">{product.title}</p>
        <p className="text-[14px] font-extrabold text-[hsl(152,55%,28%)]">
          {formatMoney(product.unitPrice, product.currency)}
          <span className="ml-1 text-[11px] font-medium text-muted-foreground">
            / {product.wholesaleUnitType}
          </span>
        </p>
        <p className="text-[11px] text-muted-foreground">
          {t("wholesale.minOrder", { defaultValue: "Min" })} {product.minOrderQty}{" "}
          {product.wholesaleUnitType}
          {product.minOrderQty === 1 ? "" : "s"}
        </p>
        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Warehouse className="h-3 w-3 shrink-0" />
          <span className="truncate">
            {supplier}
            {depot ? ` · ${depot}` : ""}
          </span>
        </p>
        {place ? (
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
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
                : "text-[hsl(152,45%,32%)]",
            )}
          >
            {avail}
          </p>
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
          "overflow-hidden rounded-2xl border border-border/70 bg-white text-left shadow-sm",
          "transition-transform active:scale-[0.99] dark:bg-[hsl(152,16%,12%)]",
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
        "block overflow-hidden rounded-2xl border border-border/70 bg-white text-left shadow-sm",
        "transition-transform active:scale-[0.99] dark:bg-[hsl(152,16%,12%)]",
        className,
      )}
      data-testid={`wholesale-card-${product.id}`}
    >
      {body}
    </Link>
  );
}
