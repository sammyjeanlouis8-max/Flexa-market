import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Boxes, PackagePlus, Plus, Warehouse } from "lucide-react";
import { cn } from "@/lib/utils";

const ACTIONS: Array<{
  href: string;
  labelKey: string;
  fallback: string;
  icon: typeof Plus;
  primary?: boolean;
  testId: string;
}> = [
  {
    href: "/wholesale/seller/warehouse",
    labelKey: "wholesale.addWarehouse",
    fallback: "+ Add Warehouse",
    icon: Plus,
    primary: true,
    testId: "wholesale-quick-add-warehouse",
  },
  {
    href: "/wholesale/seller/warehouse",
    labelKey: "wholesale.myWarehouses",
    fallback: "My Warehouses",
    icon: Warehouse,
    testId: "wholesale-quick-my-warehouses",
  },
  {
    href: "/wholesale/seller?new=1",
    labelKey: "wholesale.addProduct",
    fallback: "Add Product",
    icon: PackagePlus,
    testId: "wholesale-quick-add-product",
  },
  {
    href: "/wholesale/seller",
    labelKey: "wholesale.myProducts",
    fallback: "My Products",
    icon: Boxes,
    testId: "wholesale-quick-my-products",
  },
  {
    href: "/wholesale/seller/inventory",
    labelKey: "wholesale.inventory",
    fallback: "Inventory",
    icon: Boxes,
    testId: "wholesale-quick-inventory",
  },
];

/** Seller-facing shortcuts — Add Warehouse always visible (not buried in Settings). */
export function WholesaleSellerQuickActions({
  warehouseCount = 0,
  className,
}: {
  warehouseCount?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  const firstWarehouse = warehouseCount <= 0;

  return (
    <div className={cn("mb-4 space-y-2", className)} data-testid="wholesale-seller-quick-actions">
      {firstWarehouse ? (
        <Link
          href="/wholesale/seller/warehouse?new=1"
          className="flex items-center justify-center gap-2 rounded-xl bg-[hsl(152,55%,28%)] px-4 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[hsl(152,55%,24%)]"
          data-testid="wholesale-add-first-warehouse"
        >
          <Plus className="h-4 w-4" />
          {t("wholesale.addFirstWarehouse", { defaultValue: "Add Your First Warehouse" })}
        </Link>
      ) : (
        <Link
          href="/wholesale/seller/warehouse?new=1"
          className="flex items-center justify-center gap-2 rounded-xl bg-[hsl(152,55%,28%)] px-4 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[hsl(152,55%,24%)]"
          data-testid="wholesale-add-warehouse-cta"
        >
          <Plus className="h-4 w-4" />
          {t("wholesale.addWarehouse", { defaultValue: "+ Add Warehouse" })}
        </Link>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {ACTIONS.map((a) => {
          const Icon = a.icon;
          return (
            <Link
              key={a.testId}
              href={a.primary ? `${a.href}?new=1` : a.href}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-center text-[11px] font-bold",
                a.primary
                  ? "border-[hsl(152,45%,70%)] bg-[hsl(152,40%,96%)] text-[hsl(152,55%,22%)]"
                  : "border-border/70 bg-white text-foreground dark:bg-[hsl(152,16%,12%)]",
              )}
              data-testid={a.testId}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t(a.labelKey, { defaultValue: a.fallback })}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
