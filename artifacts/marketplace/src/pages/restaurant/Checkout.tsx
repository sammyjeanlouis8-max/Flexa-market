import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantStripePay } from "@/components/restaurant/RestaurantStripePay";
import { RestaurantEmpty, RestaurantNotice, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
  createRestaurantReservation,
  fetchRestaurant,
  formatMoney,
  placeRestaurantOrder,
  type Restaurant,
} from "@/lib/restaurantApi";
import {
  cartTotals,
  clearRestaurantCart,
  getRestaurantCart,
  setCartMeta,
  type RestaurantCartState,
} from "@/lib/restaurantCart";
import { fetchStripeConfig } from "@/lib/stripeBrowser";
import { useAuth } from "@/contexts/auth";
import { cn } from "@/lib/utils";

function newIdempotencyKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `rest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function RestaurantCheckoutPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [cart, setCart] = useState<RestaurantCartState | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<number | null>(null);
  /** One key per submit intent — retries reuse it until success clears the cart. */
  const checkoutAttempt = useRef({ scope: "", key: "" });
  const submitLock = useRef(false);

  useEffect(() => {
    const c = getRestaurantCart();
    setCart(c);
    if (c) {
      fetchRestaurant(c.restaurantId).then(setRestaurant).catch(() => setRestaurant(null));
    }
  }, []);

  const totals = cartTotals(cart, restaurant?.deliveryFee || 0, {
    freeDeliveryMin: (restaurant as any)?.freeDeliveryMin ?? null,
    feeMode: (restaurant as any)?.feeMode,
    feePerKm: (restaurant as any)?.feePerKm,
    deliveryMethod: cart?.fulfillment === "delivery" ? "merchant" : "pickup",
  });

  function updateMeta(patch: Partial<Pick<RestaurantCartState, "fulfillment" | "specialInstructions" | "deliveryAddress">>) {
    if (submitLock.current) return;
    const next = setCartMeta(patch);
    setCart(next);
  }

  async function submit() {
    if (!user) {
      setError(t("common.loginRequired", { defaultValue: "Sign in to place your order." }));
      return;
    }
    if (!cart || cart.lines.length === 0 || submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const orderLines = cart.lines.filter((l) => l.mode === "order");
      const reserveLines = cart.lines.filter((l) => l.mode === "reserve");
      const messages: string[] = [];

      if (orderLines.length) {
        const scope = JSON.stringify([user.id, cart.restaurantId, cart.updatedAt]);
        if (checkoutAttempt.current.scope !== scope) {
          const storageKey = "restaurant-checkout:" + scope;
          let key = newIdempotencyKey();
          try {
            key = sessionStorage.getItem(storageKey) || key;
            sessionStorage.setItem(storageKey, key);
          } catch {
            // Private browsing may disable storage. Keep the in-memory retry key.
          }
          checkoutAttempt.current = { scope, key };
        }
        const result = await placeRestaurantOrder(cart.restaurantId, {
          fulfillment: cart.fulfillment,
          deliveryMethod: cart.fulfillment === "delivery" ? "merchant" : "pickup",
          items: orderLines.map((l) => ({
            dailyMenuItemId: l.dailyMenuItemId,
            quantity: l.quantity,
            notes: l.notes,
            optionIds: l.optionIds,
          })),
          specialInstructions: cart.specialInstructions,
          deliveryAddress: cart.fulfillment === "delivery" ? cart.deliveryAddress : undefined,
          idempotencyKey: checkoutAttempt.current.key,
        });
        setOrderId(result.order.id);
        messages.push(
          `${t("restaurant.serverOrderId", { defaultValue: "Order ID" })} #${result.order.id}`,
        );
        for (const line of reserveLines) {
          const reservation = await createRestaurantReservation(cart.restaurantId, {
            dailyMenuItemId: line.dailyMenuItemId,
            quantity: line.quantity,
            fulfillment: cart.fulfillment,
            specialInstructions: cart.specialInstructions,
            reservationTime: line.availableFrom,
            paymentMode: cart.fulfillment === "delivery" ? "full" : "deposit",
            deliveryAddress: cart.fulfillment === "delivery" ? cart.deliveryAddress : undefined,
          });
          messages.push(`${t("restaurant.reserve")} #${reservation.id}`);
          if (reservation.payment?.clientSecret) {
            const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
            const cfg = await fetchStripeConfig({
              country: restaurant?.country || user.country,
              token,
            });
            setPublishableKey(cfg.publishableKey);
            setClientSecret(reservation.payment.clientSecret);
          }
        }
        if (result.payment?.clientSecret) {
          const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
          const cfg = await fetchStripeConfig({
            country: restaurant?.country || user.country,
            token,
          });
          setPublishableKey(cfg.publishableKey);
          setClientSecret(result.payment.clientSecret);
          // Keep cart until Stripe onPaid — do not clearRestaurantCart here.
          setDoneMsg(
            [
              ...messages,
              t("restaurant.cartKeptUntilPaid", {
                defaultValue: "Your cart is kept until payment succeeds.",
              }),
            ].join(" · "),
          );
          return;
        }
        setError(
          t("restaurant.paymentRequiredKeepCart", {
            defaultValue: "Payment could not be started. Your cart was kept — try again.",
          }),
        );
        return;
      }

      for (const line of reserveLines) {
        const reservation = await createRestaurantReservation(cart.restaurantId, {
          dailyMenuItemId: line.dailyMenuItemId,
          quantity: line.quantity,
          fulfillment: cart.fulfillment,
          specialInstructions: cart.specialInstructions,
          reservationTime: line.availableFrom,
          paymentMode: cart.fulfillment === "delivery" ? "full" : "deposit",
          deliveryAddress: cart.fulfillment === "delivery" ? cart.deliveryAddress : undefined,
        });
        messages.push(`${t("restaurant.reserve")} #${reservation.id}`);
        if (reservation.payment?.clientSecret) {
          const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
          const cfg = await fetchStripeConfig({
            country: restaurant?.country || user.country,
            token,
          });
          setPublishableKey(cfg.publishableKey);
          setClientSecret(reservation.payment.clientSecret);
          setDoneMsg(messages.join(" · "));
          return;
        }
      }

      // Reservations-only success may clear the cart.
      clearRestaurantCart();
      setCart(null);
      setDoneMsg(messages.join(" · "));
    } catch (e) {
      const code = (e as { code?: string } | null)?.code;
      if (code === "ORDER_CLOSED" || code === "CHECKOUT_CONFLICT") {
        try {
          sessionStorage.removeItem("restaurant-checkout:" + checkoutAttempt.current.scope);
        } catch { /* Use a fresh in-memory attempt on retry. */ }
        checkoutAttempt.current = { scope: "", key: "" };
        setError(t("restaurant.checkoutExpired", {
          defaultValue: "This checkout has ended. Check your orders before placing a new one.",
        }));
      } else {
        setError(e instanceof Error ? e.message : "Checkout failed");
      }
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  const methods = (restaurant as any)?.deliveryMethods as { pickup?: boolean; merchant?: boolean; flexa?: boolean } | undefined;
  const canDelivery =
    methods?.merchant
    ?? (
      (restaurant?.fulfillment === "delivery" || restaurant?.fulfillment === "both")
      && (restaurant as any)?.deliveryAvailable !== false
      && !(restaurant as any)?.deliverySuspended
    );
  const canPickup =
    methods?.pickup
    ?? (
      restaurant?.fulfillment === "pickup"
      || restaurant?.fulfillment === "both"
      || !restaurant?.fulfillment
      || (restaurant as any)?.pickupAvailable !== false
    );

  // Auto-align fulfillment when a restaurant only supports Delivery Only or Pickup Only.
  useEffect(() => {
    if (!cart || !restaurant) return;
    if (cart.fulfillment === "pickup" && !canPickup && canDelivery) {
      const next = setCartMeta({ fulfillment: "delivery" });
      if (next) setCart(next);
    } else if (cart.fulfillment === "delivery" && !canDelivery && canPickup) {
      const next = setCartMeta({ fulfillment: "pickup" });
      if (next) setCart(next);
    }
  }, [cart, restaurant, canPickup, canDelivery]);

  if (doneMsg) {
    return (
      <RestaurantPageGate requireAuth>
        <RestaurantShell title={t("restaurant.checkout", { defaultValue: "Checkout" })}>
          <div className="rounded-2xl border border-[hsl(152,40%,80%)] bg-white p-5 text-center shadow-sm">
            <p className="text-lg font-extrabold text-[hsl(152,55%,22%)]">
              {clientSecret
                ? t("restaurant.completePayment", { defaultValue: "Complete payment" })
                : t("restaurant.orderPlaced", { defaultValue: "Request sent" })}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">{doneMsg}</p>
            {orderId != null ? (
              <p className="mt-1 text-sm font-semibold">
                {t("restaurant.serverOrderId", { defaultValue: "Order ID" })} #{orderId}
              </p>
            ) : null}
            <RestaurantNotice>
              {t("restaurant.deliveryManagedByBusiness", {
                defaultValue: "Delivery is managed directly by this business.",
              })}
            </RestaurantNotice>
            {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
            {clientSecret && publishableKey ? (
              <div className="mt-4 text-left">
                <RestaurantStripePay
                  clientSecret={clientSecret}
                  publishableKey={publishableKey}
                  onPaid={() => {
                    if (getRestaurantCart()?.updatedAt === cart?.updatedAt) clearRestaurantCart();
                    try {
                      sessionStorage.removeItem("restaurant-checkout:" + checkoutAttempt.current.scope);
                    } catch { /* Storage is optional. */ }
                    setCart(null);
                    setClientSecret(null);
                    setDoneMsg(
                      orderId
                        ? `${t("restaurant.paymentReceived", { defaultValue: "Payment received" })} · ${t("restaurant.serverOrderId", { defaultValue: "Order ID" })} #${orderId}`
                        : t("restaurant.paymentReceived", { defaultValue: "Payment received" }),
                    );
                  }}
                  onFailed={(message) => {
                    setError(
                      t("restaurant.paymentFailedKeepCart", {
                        defaultValue: "Payment failed. Your cart was kept — you can try again.",
                      }) + (message ? ` (${message})` : ""),
                    );
                  }}
                />
              </div>
            ) : (
              <RestaurantNotice>{t("restaurant.paymentNote")}</RestaurantNotice>
            )}
            <div className="mt-4 flex justify-center gap-2">
              <Link href="/restaurant/cart" className="rounded-full border px-4 py-2 text-sm font-bold">
                {t("restaurant.backToCart", { defaultValue: "Back to cart" })}
              </Link>
              <Link href="/restaurant/my-orders" className="rounded-full bg-[hsl(152,55%,28%)] px-4 py-2 text-sm font-bold text-white">
                {t("restaurant.myOrdersTitle")}
              </Link>
              <Link href="/restaurant" className="rounded-full border px-4 py-2 text-sm font-bold">
                {t("restaurant.backDiscover")}
              </Link>
            </div>
          </div>
        </RestaurantShell>
      </RestaurantPageGate>
    );
  }

  if (!cart || cart.lines.length === 0) {
    return (
      <RestaurantPageGate>
        <RestaurantShell title={t("restaurant.checkout", { defaultValue: "Checkout" })}>
          <RestaurantEmpty
            title={t("restaurant.cartEmpty", { defaultValue: "Your restaurant cart is empty" })}
            body={t("restaurant.cartEmptyBody", { defaultValue: "Add meals first." })}
            action={<Link href="/restaurant">{t("restaurant.backDiscover")}</Link>}
          />
        </RestaurantShell>
      </RestaurantPageGate>
    );
  }

  return (
    <RestaurantPageGate requireAuth>
      <RestaurantShell
        title={t("restaurant.placeOrderTitle", { defaultValue: "Place Order" })}
        subtitle={cart.restaurantName}
      >
        <RestaurantNotice>{t("restaurant.paymentNote")}</RestaurantNotice>
        <RestaurantNotice>
          {t("restaurant.deliveryManagedByBusiness", {
            defaultValue: "Delivery is managed directly by this business.",
          })}
        </RestaurantNotice>
        <RestaurantNotice>
          {t("restaurant.driverPolicyNote", {
            defaultValue: "Flexa Driver never transports Flexa Restaurant food orders.",
          })}
        </RestaurantNotice>

        <div className="mt-4 space-y-4">
          <div className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              {t("restaurant.fulfillment", { defaultValue: "Pickup or Delivery" })}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={!canPickup}
                onClick={() => updateMeta({ fulfillment: "pickup" })}
                className={cn(
                  "rounded-xl border px-3 py-3 text-left text-sm font-bold disabled:opacity-40",
                  cart.fulfillment === "pickup" ? "border-[hsl(152,55%,28%)] bg-[hsl(152,45%,95%)]" : "",
                )}
              >
                <span className="block">{t("restaurant.customerPickup", { defaultValue: "Customer Pickup" })}</span>
                <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                  {t("restaurant.pickupHint", { defaultValue: "Collect at the business" })}
                </span>
              </button>
              <button
                type="button"
                disabled={!canDelivery}
                onClick={() => updateMeta({ fulfillment: "delivery" })}
                className={cn(
                  "rounded-xl border px-3 py-3 text-left text-sm font-bold disabled:opacity-40",
                  cart.fulfillment === "delivery" ? "border-[hsl(152,55%,28%)] bg-[hsl(152,45%,95%)]" : "",
                )}
                data-testid="checkout-merchant-delivery"
              >
                <span className="block">{t("restaurant.deliveredByRestaurant", { defaultValue: "Delivered by Restaurant" })}</span>
                <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                  {restaurant?.estimatedDeliveryMinutes
                    ? t("restaurant.etaShort", { defaultValue: "~{{m}} min", m: restaurant.estimatedDeliveryMinutes })
                    : t("restaurant.merchantDelivery", { defaultValue: "Merchant delivery" })}
                  {totals.deliveryFee > 0 ? ` · ${formatMoney(totals.deliveryFee, totals.currency)}` : ""}
                </span>
              </button>
            </div>
            {cart.fulfillment === "delivery" && (
              <>
                <textarea
                  className="mt-3 w-full rounded-xl border px-3 py-2 text-sm"
                  rows={2}
                  placeholder={t("restaurant.deliveryAddress", { defaultValue: "Delivery address" })}
                  value={cart.deliveryAddress}
                  onChange={(e) => updateMeta({ deliveryAddress: e.target.value })}
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  {t("restaurant.noLiveGpsUnlessAuthorized", {
                    defaultValue: "Live courier GPS is shown only when authorized location data is available.",
                  })}
                </p>
              </>
            )}
          </div>

          <div className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              {t("restaurant.orderSummary", { defaultValue: "Order summary" })}
            </p>
            <ul className="space-y-2">
              {cart.lines.map((line) => (
                <li key={`${line.mode}-${line.dailyMenuItemId}-${(line.optionIds || []).join("-")}`} className="flex justify-between text-sm">
                  <span>
                    {line.quantity} × {line.name}
                    {line.optionLabels?.length ? ` (${line.optionLabels.join(", ")})` : ""}
                    {line.mode === "reserve" ? ` (${t("restaurant.reserve")})` : ""}
                  </span>
                  <span className="font-semibold">{formatMoney(line.price * line.quantity, line.currency)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <span>{t("restaurant.subtotal", { defaultValue: "Subtotal" })}</span>
                <span>{formatMoney(totals.subtotal, totals.currency)}</span>
              </div>
              {cart.fulfillment === "delivery" && (
                <div className="flex justify-between">
                  <span>{t("restaurant.merchantDeliveryFee", { defaultValue: "Merchant delivery fee" })}</span>
                  <span>{formatMoney(totals.deliveryFee, totals.currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-extrabold">
                <span>{t("restaurant.total", { defaultValue: "Total" })}</span>
                <span>{formatMoney(totals.total, totals.currency)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("restaurant.commissionZero", { defaultValue: "Flexa commission: $0.00" })}
                {" · "}
                {t("restaurant.noFlexaDriverPayout", { defaultValue: "No Flexa driver payout for merchant delivery" })}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
            <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-muted-foreground">
              {t("restaurant.orderNotes", { defaultValue: "Order notes" })}
            </label>
            <textarea
              className="w-full rounded-xl border px-3 py-2 text-sm"
              rows={3}
              value={cart.specialInstructions}
              onChange={(e) => updateMeta({ specialInstructions: e.target.value })}
              placeholder={t("restaurant.orderNotesPlaceholder", { defaultValue: "No spicy please" })}
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <button
            type="button"
            disabled={
              submitting
              || !(cart.fulfillment === "delivery" ? canDelivery : canPickup)
              || (cart.fulfillment === "delivery" && !cart.deliveryAddress.trim())
            }
            onClick={() => void submit()}
            className="w-full rounded-2xl bg-[hsl(152,55%,28%)] py-3.5 text-sm font-extrabold text-white disabled:opacity-60"
          >
            {submitting
              ? t("common.loading", { defaultValue: "Loading…" })
              : `${t("restaurant.placeOrder")} — ${formatMoney(totals.total, totals.currency)}`}
          </button>
          <button type="button" onClick={() => setLocation("/restaurant/cart")} className="w-full text-sm font-semibold text-muted-foreground">
            {t("restaurant.backToCart", { defaultValue: "Back to cart" })}
          </button>
        </div>
      </RestaurantShell>
    </RestaurantPageGate>
  );
}
