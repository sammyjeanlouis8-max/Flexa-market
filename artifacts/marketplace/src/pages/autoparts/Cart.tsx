import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/contexts/auth";
import { createAutopartsOrder, formatAutopartsPrice } from "@/lib/autopartsApi";
import {
  acknowledgeCartCheckout,
  beginCartCheckout,
  settleCartCheckout,
  readAutopartsCart,
  removeAutopartsCartItem,
  updateAutopartsCartQty,
  type AutopartsCartItem,
} from "@/lib/autopartsCart";

export default function AutopartsCartPage() {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [, setLocation] = useLocation();
  const [rows, setRows] = useState<AutopartsCartItem[]>(() => readAutopartsCart());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function checkout() {
    if (!token || !user) {
      setLocation(`/login?next=${encodeURIComponent("/autoparts/cart")}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      for (const row of rows) {
        const attempt = beginCartCheckout(row, Number(user.id));
        const order = await createAutopartsOrder({
          listingId: row.listingId, quantity: row.quantity, fulfillmentMode: "pickup",
          checkoutKey: attempt.key, replacesCheckoutKey: attempt.replaces,
        });
        acknowledgeCartCheckout(row.listingId, attempt.key);
        if (order.paymentStatus === "paid") {
          settleCartCheckout(order);
          setRows(readAutopartsCart());
          continue;
        }
        setLocation(`/autoparts/orders/${order.id}?pay=1`);
        return;
      }
    } catch (e: any) {
      setError(e?.message || "Checkout failed");
      setRows(readAutopartsCart());
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsPageGate>
      <AutopartsShell title={t("autoparts.cart", { defaultValue: "Cart" })}>
        {rows.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.cartEmpty", { defaultValue: "Your Auto Parts cart is empty." })}
            body=""
            action={
              <Link href="/autoparts/categories" className="text-sm font-semibold text-[#287A55]">
                {t("autoparts.tabProducts", { defaultValue: "Products" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {rows.map((row) => (
              <div key={row.listingId} className="rounded-xl border bg-white p-3">
                <p className="text-sm font-bold">{row.title}</p>
                <p className="text-sm font-extrabold text-[#287A55]">
                  {formatAutopartsPrice(row.price * row.quantity, row.currency)}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" disabled={busy} className="h-8 w-8 rounded border" onClick={() => setRows(updateAutopartsCartQty(row.listingId, row.quantity - 1))}>
                    −
                  </button>
                  <span className="text-sm font-bold">{row.quantity}</span>
                  <button type="button" disabled={busy} className="h-8 w-8 rounded border" onClick={() => setRows(updateAutopartsCartQty(row.listingId, row.quantity + 1))}>
                    +
                  </button>
                  <button type="button" disabled={busy} className="ml-auto text-xs font-bold text-red-600" onClick={() => setRows(removeAutopartsCartItem(row.listingId))}>
                    {t("autoparts.remove", { defaultValue: "Remove" })}
                  </button>
                </div>
              </div>
            ))}
            {error ? <p className="text-sm font-semibold text-red-600">{error}</p> : null}
            <button
              type="button"
              disabled={busy}
              data-testid="autoparts-cart-checkout"
              onClick={() => void checkout()}
              className="w-full rounded-xl bg-[#287A55] py-3 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? t("common.loading", { defaultValue: "Loading…" }) : t("autoparts.checkout", { defaultValue: "Checkout" })}
            </button>
            <p className="text-xs text-muted-foreground">
              {t("autoparts.cartPayOne", {
                defaultValue: "Pay for one part at a time. Unpaid parts stay in your cart.",
              })}
            </p>
          </div>
        )}
        <Link href="/autoparts/orders" className="mt-4 inline-block text-sm font-bold text-[#287A55]">
          {t("autoparts.tabOrders", { defaultValue: "Orders" })}
        </Link>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
