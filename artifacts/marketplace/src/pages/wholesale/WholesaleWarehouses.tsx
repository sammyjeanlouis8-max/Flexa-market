import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  AlibabaFilterPills,
  AlibabaManufacturerCard,
  AlibabaTopMakers,
  groupProductsByManufacturer,
} from "@/components/wholesale/alibaba/AlibabaChrome";
import { ALIBABA } from "@/lib/alibabaWholesaleTheme";
import {
  fetchWarehouses,
  fetchWholesaleProducts,
  type WholesaleProduct,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";

export default function WholesaleWarehouses() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [q, setQ] = useState("");
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchWarehouses({ admin: true, verified: true }).catch(() => [] as WholesaleWarehouse[]),
      fetchWholesaleProducts({ q: q.trim() || undefined, limit: 80 }),
    ])
      .then(([wh, list]) => {
        if (cancelled) return;
        setWarehouses(wh);
        const seen = new Set<number>();
        setProducts(
          list.filter((p) => {
            if (seen.has(p.id)) return false;
            seen.add(p.id);
            return true;
          }),
        );
        setError(null);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [q]);

  const makers = useMemo(() => {
    const grouped = groupProductsByManufacturer(products);
    if (grouped.length > 0) return grouped;
    // Fallback: warehouses without product rows still appear as manufacturer cards
    return warehouses.map((w) => ({
      sellerId: w.sellerId,
      name: w.sellerName || w.name,
      avatar: null,
      verified: w.verificationStatus === "verified",
      city: w.city,
      country: w.country,
      warehouseName: w.name,
      productCount: 0,
      products: [],
    }));
  }, [products, warehouses]);

  return (
    <WholesalePageGate>
      <WholesaleShell
        alibabaBrowse
        searchValue={q}
        onSearchChange={setQ}
        onSearchSubmit={(next) => {
          setQ(next);
          if (next.trim()) setLocation(`/wholesale/search?q=${encodeURIComponent(next.trim())}`);
        }}
      >
        {error && (
          <p className="mx-3 mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 lg:mx-0">
            {error}
          </p>
        )}

        <div className="hidden border-b border-[#F0F0F0] bg-white px-5 py-4 lg:block">
          <h1 className="text-[22px] font-extrabold text-[#222]">
            {t("wholesale.manufacturersTitle", { defaultValue: "Manufacturers" })}
          </h1>
          <p className="mt-1 text-[13px] text-[#8C8C8C]">
            {t("wholesale.manufacturersSubtitle", {
              defaultValue: "Verified suppliers with warehouse stock and MOQ pricing.",
            })}
          </p>
        </div>

        <AlibabaTopMakers items={makers} />
        <AlibabaFilterPills />

        {loading ? (
          <div className="space-y-2 bg-white px-3 py-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-44 animate-pulse rounded-lg bg-[#F3F3F3]" />
            ))}
          </div>
        ) : makers.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noDepots", { defaultValue: "No verified manufacturers yet" })}
            body={t("wholesale.noDepotsBody", {
              defaultValue: "Add and verify a warehouse from Seller tools to list stock here.",
            })}
            action={
              <Link
                href="/wholesale/seller/warehouse"
                className="inline-flex rounded-full px-4 py-2.5 text-sm font-semibold text-white"
                style={{ background: ALIBABA.orange }}
              >
                {t("wholesale.addDepot", { defaultValue: "Add warehouse" })}
              </Link>
            }
          />
        ) : (
          <div
            className="overflow-hidden bg-white lg:rounded-xl lg:border lg:border-[#F0F0F0]"
            data-testid="alibaba-fabricants-feed"
          >
            {makers.map((m) => (
              <AlibabaManufacturerCard key={m.sellerId} item={m} />
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
