import { useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { MessageCircle } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleListCard,
  WholesaleShell,
  WholesaleStat,
} from "@/components/wholesale/WholesaleShell";
import {
  fetchWholesaleStore,
  formatMoney,
  startWholesaleChat,
  type WholesaleProduct,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";

export default function WholesaleStore() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/wholesale/stores/:id");
  const sellerId = Number(params?.id);
  const [sellerName, setSellerName] = useState("");
  const [businessName, setBusinessName] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chatting, setChatting] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(sellerId) || sellerId <= 0) {
      setLoading(false);
      setError(t("wholesale.storeNotFound", { defaultValue: "Store not found" }));
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchWholesaleStore(sellerId)
      .then((data) => {
        if (cancelled) return;
        setSellerName(data.seller.name);
        setBusinessName(data.profile?.businessName ?? null);
        setWarehouses(data.warehouses);
        setProducts(data.products);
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
  }, [sellerId, t]);

  return (
    <WholesalePageGate>
      <WholesaleShell
        title={businessName || sellerName || t("wholesale.store", { defaultValue: "Wholesale store" })}
        subtitle={t("wholesale.storeSubtitle", {
          defaultValue: "Chat-only storefront · verified depots",
        })}
        actions={
          Number.isFinite(sellerId) && products[0] ? (
            <button
              type="button"
              disabled={chatting}
              onClick={async () => {
                const product = products[0];
                if (!product || chatting) return;
                setChatting(true);
                setError(null);
                try {
                  const conv = await startWholesaleChat({
                    sellerId,
                    productId: product.id,
                    productTitle: product.title,
                  });
                  setLocation(`/messages/${conv.id}`);
                } catch (err: any) {
                  setError(err?.message || t("wholesale.chatFailed", { defaultValue: "Could not start chat" }));
                } finally {
                  setChatting(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-[12px] font-bold text-[hsl(152,65%,18%)] disabled:opacity-60"
              data-testid="wholesale-store-chat"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {chatting ? "…" : "Chat"}
            </button>
          ) : undefined
        }
      >
        {error && !loading ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
            <div className="mt-3">
              <Link href="/wholesale" className="font-semibold underline">
                Catalog
              </Link>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-3">
            <div className="h-20 animate-pulse rounded-2xl bg-muted/70" />
            <div className="h-16 animate-pulse rounded-2xl bg-muted/70" />
          </div>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <WholesaleStat label="Listings" value={products.length} />
              <WholesaleStat label="Depots" value={warehouses.length} />
              <WholesaleStat label="Mode" value="Chat" />
            </div>

            {warehouses.length ? (
              <div className="mb-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Depots</p>
                {warehouses.map((w) => (
                  <div key={w.id} className="rounded-xl border border-border/70 px-3 py-2 text-sm">
                    {w.name} · {w.city}, {w.country} · {w.verificationStatus}
                  </div>
                ))}
              </div>
            ) : null}

            {products.length === 0 ? (
              <WholesaleEmpty
                title={t("wholesale.noStoreProducts", { defaultValue: "No products in your country" })}
                body={t("wholesale.noStoreProductsBody", {
                  defaultValue: "This seller has no active verified-depot stock for your marketplace country.",
                })}
              />
            ) : (
              <div className="space-y-2" data-testid="wholesale-store-products">
                {products.map((p) => (
                  <WholesaleListCard
                    key={p.id}
                    href={`/wholesale/products/${p.id}`}
                    title={p.title}
                    meta={`${formatMoney(p.unitPrice, p.currency)} / ${p.wholesaleUnitType} · MOQ ${p.minOrderQty}`}
                    badge={p.category || "Wholesale"}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
