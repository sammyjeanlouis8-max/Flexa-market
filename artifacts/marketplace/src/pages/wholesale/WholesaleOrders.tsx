import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/contexts/auth";
import {
  confirmWholesaleOrderDelivered,
  fetchWholesaleOrder,
  fetchWholesaleOrders,
  formatMoney,
  shipWholesaleOrder,
  submitWholesaleOrderReview,
} from "@/lib/wholesaleApi";

function OrdersList({ role }: { role: "buyer" | "seller" }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ["wholesale-orders", user?.id, role, page],
    queryFn: () => fetchWholesaleOrders(role, page),
    enabled: !!user,
    retry: false,
  });
  const orders = list.data?.orders ?? [];
  const goBack = list.isSuccess && !orders.length && page > 1;
  useEffect(() => {
    if (goBack) setPage(page - 1);
  }, [goBack, page]);
  if (list.isPending || goBack) return <p role="status">{t("common.loading", "Loading…")}</p>;
  if (list.isError) return (
    <p role="alert" className="text-sm text-red-600">{list.error.message}{" "}
      <button className="underline" onClick={() => void list.refetch()}>{t("common.retry", "Retry")}</button>
    </p>
  );
  return (
    <div className="space-y-2">
      {orders.map((o) => (
        <Link
          key={o.id}
          href={`/wholesale/orders/${o.id}`}
          className="flex items-center justify-between rounded-xl border border-border/70 bg-white px-4 py-3 text-sm dark:bg-[hsl(152,16%,12%)]"
        >
          <div>
            <p className="font-semibold">{o.publicRef}</p>
            <p className="text-xs text-muted-foreground">
              {o.status} · {o.fulfillmentMode || "—"}
            </p>
          </div>
          <p className="font-bold">{formatMoney(o.total, o.currency)}</p>
        </Link>
      ))}
      {(page > 1 || list.data?.hasMore) && (
        <div className="flex items-center justify-between">
          <button className="min-h-11 disabled:opacity-40" disabled={page === 1} onClick={() => setPage(page - 1)}>{t("common.previous", "Previous")}</button>
          <span>{page}</span>
          <button className="min-h-11 disabled:opacity-40" disabled={!list.data?.hasMore} onClick={() => setPage(page + 1)}>{t("common.next", "Next")}</button>
        </div>
      )}
      {orders.length === 0 && <p className="text-sm text-muted-foreground">No orders yet.</p>}
    </div>
  );
}

export function WholesaleOrdersHub() {
  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell title="Wholesale orders" subtitle="Buyer and seller order dashboards">
        <div className="grid gap-6 lg:grid-cols-2">
          <section>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide">Buyer</h2>
            <OrdersList role="buyer" />
          </section>
          <section>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide">Seller</h2>
            <OrdersList role="seller" />
          </section>
        </div>
      </WholesaleShell>
    </WholesalePageGate>
  );
}

export default function WholesaleOrderDetail() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [, params] = useRoute("/wholesale/orders/:id");
  const id = Number(params?.id);
  const validId = Number.isSafeInteger(id) && id > 0;
  const detail = useQuery({
    queryKey: ["wholesale-order", user?.id, id],
    enabled: validId && !!user,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const result = await fetchWholesaleOrder(id);
      if (result?.order?.id !== id) throw new Error("Order not found");
      return result;
    },
  });
  const data = detail.data;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const load = async () => {
    setError(null);
    await detail.refetch();
  };

  useEffect(() => {
    setError(null);
    setComment("");
    setRating(5);
  }, [id]);

  const order = data?.order;
  const isBuyer = user?.id === order?.buyerId;
  const isSeller = user?.id === order?.sellerId;
  const actions = order?.actions;

  const onShip = async () => {
    if (!order || busy) return;
    setBusy(true);
    try {
      if (order.fulfillmentMode === "carrier") {
        const carrier = window.prompt("Carrier company:")?.trim();
        const trackingNumber = window.prompt("Tracking number:")?.trim();
        if (!carrier || !trackingNumber) return;
        await shipWholesaleOrder(order.id, { carrier, trackingNumber });
      } else {
        await shipWholesaleOrder(order.id, {});
      }
      await load();
    } catch (e: any) {
      setError(e?.message || "Ship failed");
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async () => {
    if (!order || busy) return;
    setBusy(true);
    try {
      await confirmWholesaleOrderDelivered(order.id);
      await load();
    } catch (e: any) {
      setError(e?.message || "Confirm failed");
    } finally {
      setBusy(false);
    }
  };

  const onReview = async () => {
    if (!order || busy) return;
    setBusy(true);
    try {
      await submitWholesaleOrderReview(order.id, { overallRating: rating, comment });
      await load();
    } catch (e: any) {
      setError(e?.message || "Review failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell title={order?.publicRef || "Order"} subtitle="Fulfillment, Livrezon / carrier, reviews">
        {error && !detail.isError && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
        {!validId || detail.isError ? (
          <div role="alert" className="space-y-2 text-sm text-red-600">
            <p>{detail.error?.message || t("wholesale.orderNotFound", "Order not found")}</p>
            {validId && <button className="min-h-11 underline" onClick={() => void load()}>
              {t("common.retry", "Retry")}
            </button>}
          </div>
        ) : !order ? (
          <p role="status" className="text-sm text-muted-foreground">{t("common.loading", "Loading…")}</p>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
              <p className="text-sm font-semibold uppercase">
                {order.status} · {order.fulfillmentMode}
              </p>
              <p className="mt-2 text-2xl font-extrabold">{formatMoney(order.total, order.currency)}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {t("wholesale.deliveryRuleHint")}
              </p>
              {order.fulfillmentMode === "livrezon" ? (
                <p className="mt-2 text-sm font-semibold">
                  {t("wholesale.livrezonDelivery")}
                  {order.deliveryId ? ` · #${order.deliveryId}` : ""}
                </p>
              ) : null}
              {order.carrier && (order.trackingNumber || order.trackingRef) ? (
                <p className="mt-2 text-sm">
                  {order.carrier}: {order.trackingNumber || order.trackingRef}
                </p>
              ) : null}
              {(order.shippingAddress || order.shippingCity) ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {[order.shippingName, order.shippingPhone, order.shippingAddress, order.shippingCity, order.shippingRegion, order.shippingPostal]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : order.fulfillmentMode === "pickup" ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {t("wholesale.warehousePickup")}
                </p>
              ) : null}
              <pre className="mt-4 overflow-auto rounded-lg bg-muted/50 p-3 text-xs">
                {JSON.stringify(order.invoice || order.receipt, null, 2)}
              </pre>
            </div>

            {isSeller && actions?.ship ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onShip()}
                className="w-full rounded-xl border border-border/70 bg-white py-3 text-sm font-bold disabled:opacity-60"
              >
                {order.fulfillmentMode === "carrier"
                  ? t("wholesale.addCarrierTracking")
                  : order.fulfillmentMode === "livrezon"
                    ? t("wholesale.markPackageReady")
                    : t("wholesale.markReadyPickup")}
              </button>
            ) : null}

            {(isBuyer || isSeller) && actions?.confirm ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onConfirm()}
                className="w-full rounded-xl border border-border/70 bg-white py-3 text-sm font-bold disabled:opacity-60"
              >
                {t("wholesale.confirmDelivered")}
              </button>
            ) : null}

            {isBuyer && actions?.review && !data.review ? (
              <div className="space-y-2 rounded-2xl border border-border/70 bg-white p-4">
                <p className="text-sm font-bold">{t("wholesale.leaveReview")}</p>
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  placeholder={t("wholesale.reviewComment")}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onReview()}
                  className="w-full rounded-xl bg-[#0B3929] py-2.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  {t("wholesale.submitReview")}
                </button>
              </div>
            ) : null}

            {data.review ? (
              <p className="text-sm">
                Review: {data.review.overallRating}/5 — {data.review.comment || "—"}
              </p>
            ) : null}

            <ul className="space-y-1 text-xs text-muted-foreground">
              {(data.events || []).map((e: any) => (
                <li key={e.id}>
                  {e.fromStatus || "—"} → {e.toStatus}: {e.note} · {new Date(e.createdAt).toLocaleString()}
                </li>
              ))}
            </ul>
            <Link href="/wholesale/orders" className="text-sm font-semibold underline">All orders</Link>
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
