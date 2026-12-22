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
  acknowledgeReservation,
  cartTotals,
  cartLineKey,
  reservationRequest,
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
  const { user } = useAuth();
  return <AccountView key={user?.id ?? "guest"} />;
}

function AccountView() {
  // A response from the previous account must not start payment or clear a new cart.
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const { t } = useTranslation();
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [cart, setCart] = useState<RestaurantCartState | null>(getRestaurantCart);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [sentReservations, setSentReservations] = useState<string[]>([]);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<number | null>(null);
  /** One key per submit intent — retries reuse it until success clears the cart. */
  const checkoutAttempt = useRef({ scope: "", key: "" });
  const submitLock = useRef(false);

  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  useEffect(() => {
    const c = getRestaurantCart();
    setCart(c);
    setRestaurant(null);
    setLoadFailed(false);
    if (!c) return;
    let cancelled = false;
    fetchRestaurant(c.restaurantId).then(result => {
      if (cancelled) return;
      if (result?.id === c.restaurantId) setRestaurant(result);
      else setLoadFailed(true);
    }).catch(() => {
      if (!cancelled) setLoadFailed(true);
    });
    return () => { cancelled = true; };
  }, [loadAttempt]);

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
      const messages = [...sentReservations];
      // Each confirmed request is independent. Persist the remaining basket
      // before the next request, so a partial failure never holds order stock.
      let remaining: RestaurantCartState | null = cart;
      for (const line of reserveLines) {
        if (!remaining) return;
        const reservation = await createRestaurantReservation(cart.restaurantId, reservationRequest(cart, line));
        if (!active.current) return;
        messages.push(`${t("restaurant.dishReserve")} #${reservation.id}`);
        setSentReservations([...messages]);
        const next: RestaurantCartState | null | undefined = acknowledgeReservation(remaining, line);
        if (next === undefined) {
          setCart(getRestaurantCart());
          setError(t("restaurant.checkoutExpired"));
          return;
        }
        remaining = next;
        setCart(remaining);
      }
      if (orderLines.length && remaining) {
        const scope = JSON.stringify([user.id, remaining.restaurantId, remaining.updatedAt]);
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
          expectedTotal: totals.total,
          expectedCurrency: totals.currency,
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
        if (!active.current) return;
        setOrderId(result.order.id);
        if (result.order.paymentStatus === "paid") {
          // The first response may have been lost after payment succeeded.
          if (getRestaurantCart()?.updatedAt === remaining.updatedAt) clearRestaurantCart();
          try { sessionStorage.removeItem("restaurant-checkout:" + checkoutAttempt.current.scope); } catch { /* optional */ }
          setCart(null);
          setDoneMsg([...messages, t("restaurant.paymentReceived")].join(" · "));
          return;
        }
        const charge = result.order.stripeChargeMinor;
        if (result.order.currency === "HTG" && result.order.stripeChargeCurrency === "USD"
            && charge != null && charge > 0) {
          messages.push(`${t("restaurant.cardCharge")} ${formatMoney(charge / 100, "USD")} USD`);
        }
        if (result.payment?.clientSecret) {
          const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
          const cfg = await fetchStripeConfig({
            country: restaurant?.country || user.country,
            token,
          });
          if (!active.current) return;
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

      setDoneMsg(messages.join(" · "));
    } catch (e) {
      const code = (e as { code?: string } | null)?.code;
      if (!active.current) return;
      if (code === "PRICE_CHANGED") {
        setError(t("restaurant.totalChanged"));
      } else if (code === "ORDER_CLOSED" || code === "CHECKOUT_CONFLICT") {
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
    ?? ((
      restaurant?.fulfillment === "pickup"
      || restaurant?.fulfillment === "both"
      || !restaurant?.fulfillment
    ) && (restaurant as any)?.pickupAvailable !== false);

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
                    if (!active.current) return;
                    if (getRestaurantCart()?.updatedAt === cart?.updatedAt) clearRestaurantCart();
                    try {
                      sessionStorage.removeItem("restaurant-checkout:" + checkoutAttempt.current.scope);
                    } catch { /* Storage is optional. */ }
                    setCart(null);
                    setClientSecret(null);
                    setError(null);
                    setDoneMsg([...sentReservations, t("restaurant.paymentReceived", { defaultValue: "Payment received" })].join(" · "));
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
            ) : !orderId ? (
              <RestaurantNotice>{t("restaurant.reserveSeparate")}</RestaurantNotice>
            ) : null}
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

  if (!restaurant) {
    return (
      <RestaurantPageGate requireAuth>
        <RestaurantShell title={t("restaurant.checkout")} subtitle={cart.restaurantName}>
          {loadFailed ? (
            <button type="button" className="w-full rounded-xl border p-4 font-semibold"
              onClick={() => setLoadAttempt(n => n + 1)}>
              {t("restaurant.retryLoad")}
            </button>
          ) : <p role="status">{t("common.loading")}</p>}
          <Link href="/restaurant/cart">{t("restaurant.backToCart")}</Link>
        </RestaurantShell>
      </RestaurantPageGate>
    );
  }

  const hasReservations = cart.lines.some(line => line.mode === "reserve");
  const reservationOnly = cart.lines.every(line => line.mode === "reserve");
  return (
    <RestaurantPageGate requireAuth>
      <RestaurantShell
        title={reservationOnly ? t("restaurant.dishReserve") : t("restaurant.placeOrderTitle", { defaultValue: "Place Order" })}
        subtitle={cart.restaurantName}
      >
        {hasReservations && <RestaurantNotice>{t("restaurant.reserveSeparate")}</RestaurantNotice>}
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
                disabled={submitting || !canPickup}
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
                disabled={submitting || !canDelivery}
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
                  maxLength={500}
                  disabled={submitting}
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
                <li key={cartLineKey(line)} className="flex justify-between text-sm">
                  <span>
                    {line.quantity} × {line.name}
                    {line.notes && <span className="block break-words text-xs">{line.notes}</span>}
                    {line.optionLabels?.length ? ` (${line.optionLabels.join(", ")})` : ""}
                    {line.mode === "reserve" ? ` (${t("restaurant.dishReserve")} ${line.reservationDate ?? ""})` : ""}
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
              {!reservationOnly && cart.fulfillment === "delivery" && (
                <div className="flex justify-between">
                  <span>{t("restaurant.merchantDeliveryFee", { defaultValue: "Merchant delivery fee" })}</span>
                  <span>{formatMoney(totals.deliveryFee, totals.currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-extrabold">
                <span>{t("restaurant.payNow")}</span>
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
              maxLength={1000}
              disabled={submitting}
              value={cart.specialInstructions}
              onChange={(e) => updateMeta({ specialInstructions: e.target.value })}
              placeholder={t("restaurant.orderNotesPlaceholder", { defaultValue: "No spicy please" })}
            />
          </div>

          {sentReservations.length > 0 && (
            <p role="status" className="text-sm font-semibold">{sentReservations.join(" · ")}</p>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <button
            type="button"
            disabled={
              submitting
              || !restaurant
              || !(cart.fulfillment === "delivery" ? canDelivery : canPickup)
              || (cart.fulfillment === "delivery" && cart.deliveryAddress.trim().length < 4)
            }
            onClick={() => void submit()}
            className="w-full rounded-2xl bg-[hsl(152,55%,28%)] py-3.5 text-sm font-extrabold text-white disabled:opacity-60"
          >
            {submitting
              ? t("common.loading", { defaultValue: "Loading…" })
              : reservationOnly ? t("restaurant.dishReserve")
              : t("restaurant.placeOrder") + " · " + formatMoney(totals.total, totals.currency)}
          </button>
          <button type="button" onClick={() => setLocation("/restaurant/cart")} className="w-full text-sm font-semibold text-muted-foreground">
            {t("restaurant.backToCart", { defaultValue: "Back to cart" })}
          </button>
        </div>
      </RestaurantShell>
    </RestaurantPageGate>
  );
}
