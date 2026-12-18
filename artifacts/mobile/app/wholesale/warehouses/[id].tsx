import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { Alert } from "react-native";
import { WarehouseStorefront } from "@/components/wholesale/WarehouseStorefront";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useLanguage } from "@/context/LanguageContext";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import {
  fetchWarehouseById,
  fetchWholesaleProductsPage,
  formatMoney,
  startWholesaleChat,
  type WholesaleProduct,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";

const ORANGE = "#FF7900";

export default function WarehousePublicStorefrontScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const warehouseId = Number(id);
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry: country });
  const browseCountry = browse.allCountries ? undefined : browse.country;
  const { t } = useLanguage();
  const router = useRouter();
  const [warehouse, setWarehouse] = useState<WholesaleWarehouse | null>(null);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const limit = 24;

  const load = useCallback(
    async (nextOffset = 0, append = false) => {
      if (!Number.isFinite(warehouseId) || warehouseId <= 0) return;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const [wh, page] = await Promise.all([
          nextOffset === 0
            ? fetchWarehouseById(warehouseId, { token: token ?? null, country: browseCountry })
            : Promise.resolve(null),
          fetchWholesaleProductsPage(
            {
              warehouseId,
              country: browseCountry,
              limit,
              offset: nextOffset,
            },
            { token: token ?? null },
          ),
        ]);
        if (wh) setWarehouse(wh);
        setProducts((prev) => (append ? [...prev, ...page.products] : page.products));
        setHasMore(page.pagination?.hasMore ?? false);
        setOffset(nextOffset + page.products.length);
      } catch (e: any) {
        setError(e?.message || "Failed to load warehouse");
        if (!append) setProducts([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [warehouseId, token, browseCountry],
  );

  useFocusEffect(
    useCallback(() => {
      void load(0, false);
    }, [load]),
  );

  return (
    <WholesaleGate>
      <WholesaleShell
        title={warehouse?.name || t("wholesale_tabWarehouses") || "Warehouse"}
        subtitle={t("wholesale_brandSubtitle") || "Wholesale · Depot · Supplier"}
        backHref="/wholesale/warehouses"
      >
        {warehouse ? (
          <WarehouseStorefront
            warehouse={{
              name: warehouse.name,
              logoUrl: warehouse.logoUrl,
              coverImageUrl: warehouse.coverImageUrl,
              address: warehouse.address ?? null,
              city: warehouse.city,
              country: warehouse.country,
              email: warehouse.email,
              phone: warehouse.phone,
              description: warehouse.description,
              verificationStatus: warehouse.verificationStatus,
            }}
            products={products.map((p) => ({
              id: p.id,
              title: p.title,
              imageUrl: p.images?.[0] || "",
              formattedPrice: formatMoney(p.unitPrice, p.currency),
              minimumOrder: p.minOrderQty,
              category: p.category,
              stockLabel:
                p.stockVisible === false
                  ? null
                  : p.stockQuantity > 0
                    ? t("wholesale_inStock") || "In stock"
                    : t("wholesale_outOfStock") || "Out of stock",
            }))}
            orange={ORANGE}
            t={(key) => t(key) || key}
            onProduct={(productId) => router.push(`/wholesale/products/${productId}` as any)}
            onStore={() => router.push(`/wholesale/stores/${warehouse.sellerId}`)}
            onMessage={() => {
              if (!token) {
                router.push("/auth/login" as any);
                return;
              }
              const first = products[0];
              if (!first) {
                Alert.alert(
                  t("wholesale_contactSupplier") || "Message",
                  t("wholesale_emptyTitle") || "No products yet to start a chat.",
                );
                return;
              }
              void startWholesaleChat(
                {
                  sellerId: warehouse.sellerId,
                  productId: first.id,
                  productTitle: first.title,
                  qty: first.minOrderQty || 1,
                },
                { token },
              )
                .then((conv) => router.push(`/chat/${conv.id}` as any))
                .catch((e: unknown) =>
                  Alert.alert("Chat", e instanceof Error ? e.message : "Could not open chat"),
                );
            }}
            loading={loading}
            loadingMore={loadingMore}
            hasMore={hasMore}
            onLoadMore={() => void load(offset, true)}
            error={error}
          />
        ) : loading ? null : (
          <WarehouseStorefront
            warehouse={{
              name: "—",
              address: "",
              city: "",
              country: "",
              verificationStatus: "pending",
            }}
            products={[]}
            orange={ORANGE}
            t={(key) => t(key) || key}
            onProduct={() => undefined}
            onMessage={() => undefined}
            loading={loading}
            error={error}
          />
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}
