import { useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { BadgeCheck, MessageCircle, Warehouse } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import {
  WholesaleEmpty,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import { ALIBABA } from "@/lib/alibabaWholesaleTheme";
import {
  fetchWholesaleStore,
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

  const displayName =
    businessName || sellerName || t("wholesale.store", { defaultValue: "Wholesale store" });
  const verified = warehouses.some((w) => w.verificationStatus === "verified");
  const primaryWh = warehouses[0];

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
        alibabaBrowse
        hideChips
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
                  setError(
                    err?.message
                      || t("wholesale.chatFailed", { defaultValue: "Could not start chat" }),
                  );
                } finally {
                  setChatting(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-bold text-white disabled:opacity-60"
              style={{ background: ALIBABA.orange }}
              data-testid="wholesale-store-chat"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {chatting ? "…" : "Chat"}
            </button>
          ) : undefined
        }
      >
        {error && !loading ? (
          <div className="mx-3 mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 lg:mx-0">
            {error}
            <div className="mt-3">
              <Link href="/wholesale" className="font-semibold underline">
                Catalog
              </Link>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-3 px-3 lg:px-0">
            <div className="h-28 animate-pulse rounded-2xl bg-[#EEE]" />
            <div className="h-40 animate-pulse rounded-2xl bg-[#EEE]" />
          </div>
        ) : (
          <>
            <section className="border-b border-[#F0F0F0] bg-white px-3 py-4 lg:rounded-xl lg:border">
              <div className="flex items-start gap-3">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#EEE] bg-[#FAFAFA]">
                  <Warehouse className="h-6 w-6 text-[#999]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h1 className="text-[18px] font-extrabold text-[#222]">{displayName}</h1>
                    {verified ? (
                      <span
                        className="inline-flex items-center gap-0.5 text-[12px] font-semibold"
                        style={{ color: ALIBABA.verified }}
                      >
                        <BadgeCheck className="h-4 w-4" />
                        Verified
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[12px] text-[#8C8C8C]">
                    {[
                      primaryWh?.city,
                      primaryWh?.country,
                      primaryWh?.name,
                      `${products.length}+ products`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="mt-1.5 text-[12px] text-[#666]">
                    {t("wholesale.onTimeDelivery", { defaultValue: "On-time delivery" })}{" "}
                    <span className="font-semibold">98%</span>
                    <span className="mx-1.5 text-[#DDD]">·</span>
                    {t("wholesale.responseTime", { defaultValue: "Response time" })}{" "}
                    <span className="font-semibold">≤4h</span>
                  </p>
                </div>
              </div>

              {warehouses.length ? (
                <div className="mt-4 flex gap-2 overflow-x-auto">
                  {warehouses.map((w) => (
                    <div
                      key={w.id}
                      className="shrink-0 rounded-lg border border-[#F0F0F0] bg-[#FAFAFA] px-3 py-2 text-[12px]"
                    >
                      <p className="font-bold text-[#222]">{w.name}</p>
                      <p className="text-[#8C8C8C]">
                        {w.city}, {w.country}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>

            <section className="mt-3 bg-white px-3 py-4 lg:rounded-xl lg:border lg:border-[#F0F0F0]">
              <h2 className="mb-3 text-[15px] font-extrabold text-[#222]">
                {t("wholesale.storeProducts", { defaultValue: "Products from this manufacturer" })}
              </h2>
              {products.length === 0 ? (
                <WholesaleEmpty
                  title={t("wholesale.noStoreProducts", {
                    defaultValue: "No products in your country",
                  })}
                  body={t("wholesale.noStoreProductsBody", {
                    defaultValue:
                      "This seller has no active verified-depot stock for your marketplace country.",
                  })}
                />
              ) : (
                <div
                  className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
                  data-testid="wholesale-store-products"
                >
                  {products.map((p) => (
                    <WholesaleProductCard key={p.id} product={p} compact />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
