import { useWholesaleVisit } from "@/lib/wholesaleHistory";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { FavoriteButton } from "@/components/wholesale/WholesaleProductActions";
import { useAuth } from "@/contexts/auth";
import { Pencil, BadgeCheck, MessageCircle, Warehouse } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import {
  WholesaleEmpty,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import { ALIBABA } from "@/lib/alibabaWholesaleTheme";
import {
  fetchWholesaleStore,
  guestShoppingCountry,
  startWholesaleChat,
} from "@/lib/wholesaleApi";

export default function WholesaleStore() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/wholesale/stores/:id");
  const { user } = useAuth();
  const sellerId = Number(params?.id);
  const [chatError, setError] = useState<string | null>(null);
  const [chatting, setChatting] = useState(false);
  const valid = Number.isSafeInteger(sellerId) && sellerId > 0;
  const ownerPreview = !!user?.id && Number(user.id) === sellerId;
  // Owner store: no shopping-country filter so multi-country listings stay visible.
  const country = ownerPreview ? "" : (user?.country || guestShoppingCountry());
  const store = useInfiniteQuery({
    queryKey: ["wholesale-store", sellerId, user?.id, country || "owner"],
    enabled: valid,
    staleTime: 0,
    queryFn: ({ pageParam }) => fetchWholesaleStore(sellerId, pageParam, country),
    initialPageParam: 0,
    getNextPageParam: ({ pagination }) => pagination?.hasMore ? pagination.offset + pagination.limit : undefined,
    retry: false,
  });
  const first = store.data?.pages[0];
  const loading = store.isLoading;
  const error = !valid ? t("wholesale.storeNotFound", { defaultValue: "Store not found" }) : store.error?.message || chatError;
  const products = store.data?.pages.flatMap(page => page.products) || [];
  const warehouses = first?.warehouses || [];
  const displayName = first?.profile?.businessName || first?.seller.name || t("wholesale.wholesale_store");
  const logo = first?.profile?.settings?.logoUrl || first?.seller.avatar;
  const cover = first?.profile?.settings?.coverUrl || warehouses.find(w => w.coverImageUrl)?.coverImageUrl;
  const verified = warehouses.some(w => w.verificationStatus === "verified");
  const primaryWh = warehouses[0];
  const owner = ownerPreview;
  const picker = useRef<HTMLDialogElement>(null);
  async function contact(product: typeof products[number]) {
    if (!product || chatting) return;
    picker.current?.close();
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
  }

  const tabs = [
    ["products", t("wholesale.products")],
    ["about", t("wholesale.storeAbout")],
    ["reviews", t("wholesale.reviewsTitle")],
    ["warehouses", t("wholesale.heroWarehouses")],
  ] as const;
  const visit = useWholesaleVisit(`store:${sellerId}:${user?.id}:${country}`, !!first);
  const [selection, select] = useState<{ seller: number; tab: typeof tabs[number][0] }>();
  const tab = selection?.seller === sellerId ? selection.tab : (tabs.find(([key]) => key === visit.saved.tab)?.[0] ?? "products");

  return (
    <WholesalePageGate>
      <WholesaleShell
        alibabaBrowse
        hideChips
        actions={
          !owner && Number.isFinite(sellerId) && products[0] ? (
            <button
              type="button"
              disabled={chatting}
              onClick={() => user ? picker.current?.showModal() : setLocation("/auth/login")}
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
        <dialog ref={picker} className="m-auto max-h-[80dvh] w-[min(90vw,420px)] rounded-2xl p-5 backdrop:bg-black/40" aria-labelledby="store-picker-title">
          <h2 id="store-picker-title" className="mb-2 text-lg font-bold">{t("wholesale.chooseItem")}</h2>
          {products.map(product => (
            <button key={product.id} className="block w-full border-b py-3 text-left hover:bg-emerald-50"
              onClick={() => void contact(product)}>{product.title} · {product.minOrderQty} {product.wholesaleUnitType}</button>
          ))}
          {store.hasNextPage && <button className="p-3" disabled={store.isFetching} onClick={() => void store.fetchNextPage()}>{t("wholesale.moreProducts")}</button>}
          <button className="mt-3 block w-full rounded-full bg-[#005C40] p-3 text-white" onClick={() => picker.current?.close()}>{t("wholesale.closePicker")}</button>
        </dialog>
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
        ) : !first ? null : (
          <>
            <section className="border-b border-[#F0F0F0] bg-white dark:bg-slate-900 dark:border-slate-700 px-3 py-4 lg:rounded-xl lg:border">
              {cover && <img src={cover} alt="" className="mb-3 h-40 w-full rounded-xl object-cover md:h-56" />}
              <div className="flex items-start gap-3">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#EEE] bg-[#FAFAFA]">
                  {logo ? <img src={logo} alt="" className="h-full w-full rounded-full object-cover" /> : <Warehouse className="h-6 w-6 text-[#999]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h1 className="text-[18px] font-extrabold text-[#222] dark:text-white">{displayName}</h1>
                    {verified ? (
                      <span
                        className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300"
                      >
                        <BadgeCheck className="h-4 w-4" />
                        {t("wholesale.verified")}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {[
                      primaryWh?.city,
                      primaryWh?.country,
                      primaryWh?.name,
                      `${first.pagination?.total ?? products.length} ${t("wholesale.products").toLowerCase()}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {first.profile?.bio && <p className="mt-2 text-sm">{first.profile.bio}</p>}
                </div>
              </div>
              {owner && (
                <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold text-emerald-800 [&>a]:rounded-full [&>a]:border [&>a]:border-current [&>a]:px-3 [&>a]:py-2">
                  <Link href="/wholesale/seller/profile">{t("wholesale.editStoreProfile")}</Link>
                  <Link href="/wholesale/seller/warehouse">{t("wholesale.myWarehouses")}</Link>

                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-1.5 pb-1" role="group" aria-label={displayName}>
                {tabs.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={id === tab}
                    onClick={() => { visit.save({ tab: id }); select({seller: sellerId, tab: id}); }}
                    className="min-h-11 shrink-0 rounded-full border px-2 text-xs sm:px-4 sm:text-sm font-bold text-slate-600 dark:text-slate-200 aria-pressed:border-[#005C40] aria-pressed:bg-[#005C40] aria-pressed:text-white">
                    {label}
                  </button>
                ))}
              </div>
              {tab === "about" && (
                <div className="mt-4 space-y-2 text-sm">
                  <h2 className="text-lg font-bold">{displayName}</h2>
                  <p>{first.profile?.bio || first.seller.name}</p>
                  <p>{[primaryWh?.city, primaryWh?.country || first.seller.country].filter(Boolean).join(", ")}</p>
                  <p>{t("wholesale.heroWarehouses")} · {warehouses.length}</p>
                </div>
              )}
              {tab === "reviews" && (
                <div className="mt-4 text-sm">
                  {first.ratings?.length ? first.ratings.map(({ stars, count }) => (
                    <p key={stars} className="py-1 font-semibold">{stars} / 5 ★ · {count}</p>
                  )) : <p>{t(first.ratings ? "wholesale.noReviewsYet" : "wholesale.publicReviewsUnavailable")}</p>}
                  {owner && <Link className="font-semibold text-[#005C40] underline" href="/wholesale/seller/reviews">{t("wholesale.reviewsTitle")} →</Link>}
                </div>
              )}
              {tab === "warehouses" && !warehouses.length && <p className="mt-4">{t("wholesale.noDepots")}</p>}
              {tab === "warehouses" && warehouses.length ? (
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

            {tab === "products" && <section className="px-3 py-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {owner ? t("wholesale.myProducts") : t("wholesale.products")}
              </h2>
              {owner && products.length > 0 && <Link href="/wholesale/seller" className="inline-flex min-h-11 items-center rounded-full bg-[#005C40] px-4 py-2 text-sm font-bold text-white">+ {t("wholesale.addProduct")}</Link>}
              </div>
              {products.length === 0 ? (
                <WholesaleEmpty
                  title={
                    owner
                      ? t("wholesale.emptySellerTitle", {
                          defaultValue: "No wholesale listings yet",
                        })
                      : t("wholesale.noStoreProducts", {
                          defaultValue: "No products in your country",
                        })
                  }
                  body={
                    owner
                      ? t("wholesale.emptySellerBody", {
                          defaultValue:
                            "Publish depot stock with volume pricing. Edit and manage listings from your store.",
                        })
                      : t("wholesale.noStoreProductsBody", {
                          defaultValue:
                            "This seller has no active verified-depot stock for your marketplace country.",
                        })
                  }
                  action={
                    owner ? (
                      <Link
                        href="/wholesale/seller"
                        className="inline-flex min-h-11 items-center rounded-full bg-[#005C40] px-4 py-2 text-sm font-bold text-white"
                        data-testid="wholesale-store-empty-add"
                      >
                        + {t("wholesale.addProduct")}
                      </Link>
                    ) : undefined
                  }
                />
              ) : (
                <div
                  className="fw-product-grid fw-store-grid"
                  data-testid="wholesale-store-products"
                >
                  {products.map((p) => (
                    <div key={p.id} className="relative min-w-0">
                      <WholesaleProductCard product={p} compact store className="h-full w-full" />
                      {user?.id === p.sellerId ? (
                        <Link
                          href={`/wholesale/seller/products/${p.id}/edit`}
                          aria-label={t("wholesale.wholesale_editProduct")}
                          className="absolute left-2 top-2 z-10 inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-800 shadow-sm"
                          data-testid={`wholesale-store-edit-${p.id}`}
                        >
                          <Pencil size={14} />
                          {t("common.edit", { defaultValue: "Edit" })}
                        </Link>
                      ) : (
                        <div className="absolute right-2 top-2">
                          <FavoriteButton product={p} compact />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {store.hasNextPage && (
                <button className="mt-4 w-full rounded-lg border p-3 font-semibold text-emerald-800"
                  disabled={store.isFetching} onClick={() => void store.fetchNextPage()}>
                  {t("wholesale.moreProducts")}
                </button>
              )}
            </section>}
          </>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
