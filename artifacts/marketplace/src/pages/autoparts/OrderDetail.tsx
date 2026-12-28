import { settleCartCheckout } from "@/lib/autopartsCart";
import { useCallback, useEffect, useState } from "react";
import { useRoute, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { AutopartsStripePay } from "@/components/autoparts/AutopartsStripePay";
import { useAuth } from "@/contexts/auth";
import { fetchStripeConfig } from "@/lib/stripeBrowser";
import {
  confirmAutopartsOrderDelivered,
  fetchAutopartsOrder,
  formatAutopartsPrice,
  payAutopartsOrder,
  shipAutopartsOrder,
  submitAutopartsOrderReview,
  verifyAutopartsOrderPayment,
  type AutopartsOrder,
} from "@/lib/autopartsApi";

export default function AutopartsOrderDetailPage() {
  const [, params] = useRoute("/autoparts/orders/:id");
  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell title="Order">
        <Body id={Number(params?.id)} />
      </AutopartsShell>
    </AutopartsPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const search = useSearch();
  const [order, setOrder] = useState<AutopartsOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const wantsPay = search.includes("pay=1");

  const reload = useCallback(async () => {
    const o = await fetchAutopartsOrder(id);
    setOrder(o);
    if (Number(user?.id) === o.buyerId) settleCartCheckout(o);
    return o;
  }, [id, user?.id]);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    setLoading(true);
    reload()
      .then(async (o) => {
        if (cancelled) return;
        setError(null);
        if (wantsPay && o.status === "awaiting_payment" && !["paid", "refunded"].includes(o.paymentStatus)) {
          try {
            const paid = await payAutopartsOrder(o.id);
            const secret = (paid.payment as any)?.clientSecret as string | null;
            if (!secret && paid.order.paymentStatus === "paid") await reload();
            if (secret) {
              const cfg = await fetchStripeConfig({ country: user?.country });
              if (!cancelled) {
                setClientSecret(secret);
                setPublishableKey(cfg.publishableKey);
              }
            }
          } catch {
            if (!cancelled) setError(t("autoparts.paymentRetry", { defaultValue: "Payment unavailable. Please retry." }));
          }
        }
        if (search.includes("paid=1") && o.paymentStatus !== "paid") {
          await verifyAutopartsOrderPayment(o.id).catch(() => null);
          if (!cancelled) await reload();
        }
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setOrder(null);
          setError(e.message || "Error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, reload, search, t, user?.country, wantsPay]);

  async function onPay() {
    if (!order || busy) return;
    setBusy(true);
    setError(null);
    try {
      const paid = await payAutopartsOrder(order.id);
      const secret = (paid.payment as any)?.clientSecret as string | null;
      if (!secret) {
        await reload();
        return;
      }
      const cfg = await fetchStripeConfig({ country: user?.country });
      setClientSecret(secret);
      setPublishableKey(cfg.publishableKey);
    } catch (e: any) {
      setError(e?.message || "Payment failed");
    } finally {
      setBusy(false);
    }
  }

  async function onPaid() {
    await verifyAutopartsOrderPayment(id).catch(() => null);
    setClientSecret(null);
    await reload();
  }

  async function onShip() {
    if (!order || busy) return;
    setBusy(true);
    try {
      if (order.fulfillmentMode === "carrier") {
        const carrier = window.prompt("Carrier company:")?.trim();
        const trackingNumber = window.prompt("Tracking number:")?.trim();
        if (!carrier || !trackingNumber) return;
        await shipAutopartsOrder(order.id, { carrier, trackingNumber });
      } else {
        await shipAutopartsOrder(order.id, {});
      }
      await reload();
    } catch (e: any) {
      setError(e?.message || "Ship failed");
    } finally {
      setBusy(false);
    }
  }

  async function onConfirm() {
    if (!order || busy) return;
    setBusy(true);
    try {
      await confirmAutopartsOrderDelivered(order.id);
      await reload();
    } catch (e: any) {
      setError(e?.message || "Confirm failed");
    } finally {
      setBusy(false);
    }
  }

  async function onReview() {
    if (!order || busy) return;
    setBusy(true);
    try {
      await submitAutopartsOrderReview(order.id, { overallRating: rating, comment });
      await reload();
    } catch (e: any) {
      setError(e?.message || "Review failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>;
  }
  if (error && !order) {
    return <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error} />;
  }
  if (!order) {
    return <AutopartsEmpty title={t("autoparts.orderNotFound", { defaultValue: "Order not found" })} body="" />;
  }

  const isBuyer = user?.id === order.buyerId;
  const isSeller = user?.id === order.sellerId;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
        <p className="text-lg font-black">#{order.id}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {order.status} · {order.paymentStatus} · {order.fulfillmentMode}
        </p>
        <p className="mt-2 text-xl font-extrabold text-[hsl(152,45%,32%)]">
          {formatAutopartsPrice(order.total ?? order.totalMinor / 100, order.currency)}
        </p>
        {order.carrier && order.trackingNumber ? (
          <p className="mt-2 text-xs font-semibold">
            {order.carrier}: {order.trackingNumber}
          </p>
        ) : null}
        {order.deliveryId ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Livrezon #{order.deliveryId}
          </p>
        ) : null}
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {clientSecret && publishableKey && order.paymentStatus !== "paid" ? (
        <AutopartsStripePay
          clientSecret={clientSecret}
          publishableKey={publishableKey}
          onPaid={() => void onPaid()}
          onCancel={() => setClientSecret(null)}
        />
      ) : null}

      {isBuyer && order.status === "awaiting_payment" && !["paid", "refunded"].includes(order.paymentStatus) && !clientSecret ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onPay()}
          className="w-full rounded-xl bg-[hsl(152,45%,32%)] py-3 text-sm font-bold text-white disabled:opacity-60"
        >
          {t("autoparts.payNow", { defaultValue: "Pay now" })}
        </button>
      ) : null}

      {isSeller && order.paymentStatus === "paid" && ["paid", "preparing"].includes(order.status) ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onShip()}
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white py-3 text-sm font-bold disabled:opacity-60"
        >
          {order.fulfillmentMode === "carrier"
            ? t("autoparts.addTracking", { defaultValue: "Add carrier tracking" })
            : order.fulfillmentMode === "livrezon"
              ? t("autoparts.markPackageReady", { defaultValue: "Mark package ready" })
              : t("autoparts.markReadyPickup", { defaultValue: "Mark ready for pickup" })}
        </button>
      ) : null}

      {isBuyer && order.paymentStatus === "paid" && (
          (order.fulfillmentMode === "pickup" && order.status === "ready_for_fulfillment") ||
          (order.fulfillmentMode === "carrier" && order.status === "shipped" && !!order.trackingNumber)
        ) ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onConfirm()}
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white py-3 text-sm font-bold disabled:opacity-60"
        >
          {t("autoparts.confirmDelivered", { defaultValue: "Confirm delivered" })}
        </button>
      ) : null}

      {isBuyer && order.paymentStatus === "paid" && order.status === "delivered" ? (
        <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 space-y-2">
          <p className="text-sm font-bold">{t("autoparts.leaveReview", { defaultValue: "Leave a review" })}</p>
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
            placeholder={t("autoparts.reviewComment", { defaultValue: "Comment" })}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void onReview()}
            className="w-full rounded-xl bg-[#0B3929] py-2.5 text-sm font-bold text-white disabled:opacity-60"
          >
            {t("autoparts.submitReview", { defaultValue: "Submit review" })}
          </button>
        </div>
      ) : null}
    </div>
  );
}
