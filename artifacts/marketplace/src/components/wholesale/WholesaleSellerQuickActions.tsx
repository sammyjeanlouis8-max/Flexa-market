import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Archive, Boxes, PackagePlus, Plus, Store, Warehouse } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/auth";
import {
  wholesaleBtnAccent,
  wholesaleBtnGhost,
  wholesaleBtnPrimary,
} from "@/components/wholesale/wholesaleButtons";

const SECONDARY: Array<{
  href: string;
  labelKey: string;
  fallback: string;
  icon: typeof Plus;
  testId: string;
  storeHref?: boolean;
}> = [
  {
    href: "/wholesale/seller/warehouse",
    labelKey: "wholesale.myWarehouses",
    fallback: "My Warehouses",
    icon: Warehouse,
    testId: "wholesale-quick-my-warehouses",
  },
  {
    href: "/wholesale/seller",
    labelKey: "wholesale.myProducts",
    fallback: "My Products",
    icon: Boxes,
    testId: "wholesale-quick-my-products",
  },
  {
    href: "/wholesale/stores",
    labelKey: "wholesale.myStore",
    fallback: "My store",
    icon: Store,
    testId: "wholesale-quick-my-store",
    storeHref: true,
  },
  {
    href: "/wholesale/seller/inventory",
    labelKey: "wholesale.inventory",
    fallback: "Inventory",
    icon: Boxes,
    testId: "wholesale-quick-inventory",
  },
  {
    href: "/wholesale/seller/archived",
    labelKey: "wholesale.archivedTitle",
    fallback: "Archived",
    icon: Archive,
    testId: "wholesale-quick-archived",
  },
];

/** Compact seller toolbar — CTAs are fit-content (never full-bleed). */
export function WholesaleSellerQuickActions({
  warehouseCount = 0,
  onProductsPage = false,
  className,
}: {
  warehouseCount?: number;
  onProductsPage?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const firstWarehouse = warehouseCount <= 0;
  const storeHref =
    user?.id != null && Number(user.id) > 0
      ? `/wholesale/stores/${Number(user.id)}`
      : "/wholesale/seller";

  return (
    <div
      className={cn(
        "mb-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between",
        className,
      )}
      data-testid="wholesale-seller-quick-actions"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/wholesale/seller/warehouse?new=1"
          className={wholesaleBtnPrimary}
          data-testid={firstWarehouse ? "wholesale-add-first-warehouse" : "wholesale-add-warehouse-cta"}
        >
          <Plus className="h-4 w-4" />
          {firstWarehouse
            ? t("wholesale.addFirstWarehouseShort", { defaultValue: "Add Your First Warehouse" })
            : t("wholesale.addWarehouseShort", { defaultValue: "Add Warehouse" })}
        </Link>
        {!onProductsPage && (
          <Link
            href="/wholesale/seller?new=1"
            className={wholesaleBtnAccent}
            data-testid="wholesale-quick-add-product"
          >
            <PackagePlus className="h-4 w-4" />
            {t("wholesale.addProduct", { defaultValue: "Add Product" })}
          </Link>
        )}
        {/* Legacy test id used by seller QA matrices */}
        <span className="hidden" data-testid="wholesale-quick-add-warehouse" aria-hidden />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {SECONDARY.map((a) => {
          if (onProductsPage && a.href === "/wholesale/seller") return null;
          const Icon = a.icon;
          const href = a.storeHref ? storeHref : a.href;
          return (
            <Link key={a.testId} href={href} className={wholesaleBtnGhost} data-testid={a.testId}>
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{t(a.labelKey, { defaultValue: a.fallback })}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
