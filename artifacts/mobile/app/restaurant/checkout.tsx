import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchMyRestaurantOrder,
  fetchRestaurant,
  formatMoney,
  isRestaurantOrderPaid,
  placeRestaurantOrder,
  type Restaurant,
} from "@/lib/restaurantApi";
import {
  cartTotals,
  clearPendingCheckout,
  finishPaidCheckout,
  getPendingCheckout,
  getRestaurantCart,
  orderableLines,
  savePendingCheckout,
  setCartMeta,
  type RestaurantCartState,
} from "@/lib/restaurantCart";
import { presentRestaurantPayment } from "@/lib/restaurantStripePay";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

type CheckoutStatus =
  | "idle"
  | "loading"
  | "submitting"
  | "payment_pending"
  | "payment_failed"
  | "payment_canceled"
  | "confirmed"
  | "error";

function newKey() {
  return `rest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function RestaurantCheckoutScreen() {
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
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browseCountry = user?.country || marketCountry || "Haiti";
  const router = useRouter();
  const idem = useRef(newKey());
  const checkoutScope = useRef("");
  const submittingRef = useRef(false);
  const [cart, setCart] = useState<RestaurantCartState | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [restaurantLoading, setRestaurantLoading] = useState(true);
  const [restaurantError, setRestaurantError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkoutStatus, setCheckoutStatus] = useState<CheckoutStatus>("idle");
  const [pendingOrderId, setPendingOrderId] = useState<number | null>(null);
  const [confirmedLabel, setConfirmedLabel] = useState<string | null>(null);

  const loadRestaurantAndCart = useCallback(async () => {
    setCheckoutStatus((s) => (s === "confirmed" ? s : "loading"));
    setRestaurantLoading(true);
    setRestaurantError(null);
    try {
      const c = await getRestaurantCart();
      setCart(c);
      const pending = await getPendingCheckout();
      const matches = !!pending && !!c && pending.customerId === user?.id
        && pending.restaurantId === c.restaurantId && pending.cartVersion === c.updatedAt;
      setPendingOrderId(matches ? pending.orderId ?? null : null);
      if (matches) {
        idem.current = pending.idempotencyKey;
        checkoutScope.current = JSON.stringify([user?.id, c.restaurantId, c.updatedAt]);
      }
      if (!c) {
        setRestaurant(null);
        return;
      }
      const r = await fetchRestaurant(c.restaurantId, { token, country: browseCountry });
      setRestaurant(r);
    } catch (e: any) {
      setRestaurant(null);
      setRestaurantError(e?.message || t("restaurant_loadError") || "Unable to load restaurant");
    } finally {
      setRestaurantLoading(false);
      setCheckoutStatus((s) => (s === "loading" ? "idle" : s));
    }
  }, [token, user?.id, browseCountry, t]);

  useEffect(() => {
    void loadRestaurantAndCart();
  }, [loadRestaurantAndCart]);

  const verifyPendingPayment = useCallback(async (orderId: number) => {
    if (!token || !user || !orderId) return;
    try {
      const order = await fetchMyRestaurantOrder(orderId, { token });
      if (!active.current) return;
      if (isRestaurantOrderPaid(order)) {
        await finishPaidCheckout(user.id, orderId);
        if (!active.current) return;
        setCart(null);
        setPendingOrderId(orderId);
        setCheckoutStatus("confirmed");
        setConfirmedLabel(
          `#${orderId} · ${t("restaurant_orderPlaced") || "Order placed"}`,
        );
        setError(null);
        return;
      }
      const pay = String(order?.paymentStatus || "").toLowerCase();
      if (pay === "failed") {
        setCheckoutStatus("payment_failed");
        setError(t("restaurant_paymentFailed") || "Payment failed. Please try again.");
      } else if (pay === "canceled" || pay === "expired") {
        setCheckoutStatus("payment_canceled");
        setError(
          t("restaurant_paymentCanceled")
            || "Paiement annulé. Votre commande reste en attente de paiement.",
        );
      }
    } catch {
      /* keep current status */
    }
  }, [token, user, t]);

  useFocusEffect(
    useCallback(() => {
      if (pendingOrderId && checkoutStatus === "payment_pending") {
        void verifyPendingPayment(pendingOrderId);
      }
    }, [pendingOrderId, checkoutStatus, verifyPendingPayment]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && pendingOrderId && checkoutStatus === "payment_pending") {
        void verifyPendingPayment(pendingOrderId);
      }
    });
    return () => sub.remove();
  }, [pendingOrderId, checkoutStatus, verifyPendingPayment]);

  const canPickup = Boolean(
    restaurant
    && (restaurant.fulfillment === "pickup" || restaurant.fulfillment === "both")
    && restaurant.pickupAvailable !== false
    && !restaurant.temporarilyClosed,
  );

  const canDelivery = Boolean(
    restaurant
    && (restaurant.fulfillment === "delivery" || restaurant.fulfillment === "both")
    && restaurant.deliveryAvailable !== false
    && !restaurant.deliverySuspended
    && !restaurant.temporarilyClosed,
  );

  // Auto-align fulfillment when the restaurant only offers Delivery Only or Pickup Only.
  useEffect(() => {
    if (!cart || !restaurant) return;
    if (cart.fulfillment === "pickup" && !canPickup && canDelivery) {
      void setCartMeta({ fulfillment: "delivery" }).then(setCart);
    } else if (cart.fulfillment === "delivery" && !canDelivery && canPickup) {
      void setCartMeta({ fulfillment: "pickup" }).then(setCart);
    }
  }, [cart, restaurant, canPickup, canDelivery]);

  const orderLines = useMemo(() => orderableLines(cart), [cart]);

  const rawDeliveryFee = restaurant?.deliveryFee;
  const deliveryFee =
    cart?.fulfillment === "delivery"
      ? Number(rawDeliveryFee ?? 0)
      : 0;

  const validDeliveryFee =
    deliveryFee !== null
    && Number.isFinite(deliveryFee)
    && deliveryFee >= 0;

  const totals =
    cart && restaurant && validDeliveryFee
      ? cartTotals(cart, deliveryFee as number, restaurant.freeDeliveryMin)
      : null;

  const selectedFulfillmentAvailable =
    cart?.fulfillment === "delivery"
      ? canDelivery
      : cart?.fulfillment === "pickup"
        ? canPickup
        : false;

  const hasValidAddress =
    cart?.fulfillment !== "delivery" || (cart?.deliveryAddress?.trim().length ?? 0) >= 4;

  const restaurantAcceptsOrders =
    Boolean(restaurant)
    && ["published", "approved"].includes(String(restaurant?.status || "").toLowerCase())
    && !restaurant?.temporarilyClosed;

  const canSubmit = Boolean(
    user
    && token
    && restaurant
    && !restaurantLoading
    && !restaurantError
    && !submitting
    && checkoutStatus !== "submitting"
    && checkoutStatus !== "confirmed"
    && orderLines.length > 0
    && selectedFulfillmentAvailable
    && hasValidAddress
    && validDeliveryFee
    && totals
    && restaurantAcceptsOrders,
  );

  async function updateFulfillment(f: "pickup" | "delivery") {
    if (f === "pickup" && !canPickup) {
      setError(t("restaurant_pickupUnavailable") || "Le retrait est indisponible.");
      return;
    }
    if (f === "delivery" && !canDelivery) {
      setError(t("restaurant_deliveryUnavailable") || "La livraison est indisponible.");
      return;
    }
    const next = await setCartMeta({ fulfillment: f });
    setCart(next);
    setError(null);
  }

  async function submit() {
    if (submittingRef.current) return;
    if (!user || !token) {
      setCheckoutStatus("error");
      setError(t("common_loginRequired") || "Sign in required");
      return;
    }
    if (!canSubmit || !cart || !restaurant || !totals) {
      if (cart?.fulfillment === "pickup" && !canPickup) {
        setError(t("restaurant_pickupUnavailable") || "Le retrait est indisponible.");
      } else if (cart?.fulfillment === "delivery" && !canDelivery) {
        setError(t("restaurant_deliveryUnavailable") || "La livraison est indisponible.");
      } else if (cart?.fulfillment === "delivery" && !validDeliveryFee) {
        setError(
          t("restaurant_deliveryFeeUnknown")
            || "Impossible de calculer les frais de livraison.",
        );
      } else if (!hasValidAddress) {
        setError(t("restaurant_deliveryAddressRequired") || "Delivery address required");
      }
      return;
    }

    if (cart.fulfillment === "pickup" && !canPickup) {
      setError(t("restaurant_pickupUnavailable") || "Le retrait est indisponible.");
      return;
    }
    if (cart.fulfillment === "delivery" && !canDelivery) {
      setError(t("restaurant_deliveryUnavailable") || "La livraison est indisponible.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setCheckoutStatus("submitting");
    setError(null);

    try {
      const scope = JSON.stringify([user.id, cart.restaurantId, cart.updatedAt]);
      if (checkoutScope.current !== scope) {
        checkoutScope.current = scope;
        idem.current = newKey();
        setPendingOrderId(null);
      }
      // A lost response must replay the same checkout, even after an app restart.
      const recovery = {
        customerId: user.id,
        cartVersion: cart.updatedAt,
        restaurantId: cart.restaurantId,
        idempotencyKey: idem.current,
        updatedAt: new Date().toISOString(),
      };
      await savePendingCheckout(recovery);
      if (!active.current) return;
      const result = await placeRestaurantOrder(
        cart.restaurantId,
        {
          fulfillment: cart.fulfillment,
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
          idempotencyKey: idem.current,
        },
        { token },
      );

      if (!active.current) return;
      setPendingOrderId(result.order.id);
      await savePendingCheckout({ ...recovery, orderId: result.order.id });
      if (!active.current) return;

      // Pay-later / cash / zero-total — trust backend order status only.
      if (!result.payment?.clientSecret) {
        if (isRestaurantOrderPaid(result.order)) {
          await finishPaidCheckout(user.id, result.order.id);
          if (!active.current) return;
          setCart(null);
          setCheckoutStatus("confirmed");
          setConfirmedLabel(
            `#${result.order.id} · ${t("restaurant_orderPlaced") || "Order placed"}`,
          );
          return;
        }
        setCheckoutStatus("payment_pending");
        setError(
          t("restaurant_completePayment")
            || "Complete payment to confirm your order.",
        );
        return;
      }

      // Use the persisted Stripe amount, never a second client-side exchange rate.
      const charge = result.order.stripeChargeMinor;
      if (result.order.currency === "HTG" && result.order.stripeChargeCurrency === "USD"
          && charge != null && charge > 0) {
        const proceed = await new Promise<boolean>(resolve => {
          Alert.alert(t("restaurant_cardCharge"), formatMoney(charge / 100, "USD") + " USD", [
            { text: t("restaurant_dishBack"), style: "cancel", onPress: () => resolve(false) },
            { text: t("restaurant_confirmCharge"), onPress: () => resolve(true) },
          ], { cancelable: true, onDismiss: () => resolve(false) });
        });
        if (!active.current) return;
        if (!proceed) {
          setCheckoutStatus("payment_canceled");
          setError(t("restaurant_paymentCanceled"));
          return;
        }
      }
      const payResult = await presentRestaurantPayment({
        clientSecret: result.payment.clientSecret,
        orderId: result.order.id,
        token,
        country: user?.country,
        merchantDisplayName: restaurant?.name || "Flexa Restaurant",
      });

      if (!active.current) return;
      if (payResult.status === "canceled") {
        setCheckoutStatus("payment_canceled");
        setPendingOrderId(result.order.id);
        setError(
          t("restaurant_paymentCanceled")
            || "Paiement annulé. Votre commande reste en attente de paiement.",
        );
        return;
      }

      if (payResult.status === "failed") {
        setCheckoutStatus("payment_failed");
        setPendingOrderId(result.order.id);
        setError(
          payResult.message
            || t("restaurant_paymentFailed")
            || "Le paiement a échoué. Veuillez réessayer.",
        );
        return;
      }

      if (payResult.status === "unavailable") {
        setCheckoutStatus("payment_pending");
        setPendingOrderId(result.order.id);
        setError(
          payResult.message
            || t("restaurant_paymentPending")
            || "Paiement en cours. Nous confirmerons dès réception.",
        );
        return;
      }

      // SDK "completed" — still verify authoritative backend status.
      const verified = await fetchMyRestaurantOrder(result.order.id, { token });
      if (!active.current) return;
      if (isRestaurantOrderPaid(verified)) {
        await finishPaidCheckout(user.id, result.order.id);
        if (!active.current) return;
        setCart(null);
        setCheckoutStatus("confirmed");
        setConfirmedLabel(
          `#${result.order.id} · ${t("restaurant_orderPlaced") || "Order placed"}`,
        );
        setError(null);
        return;
      }

      setCheckoutStatus("payment_pending");
      setPendingOrderId(result.order.id);
      setError(
        t("restaurant_paymentPending")
          || "Paiement en cours. Nous confirmerons dès réception.",
      );
    } catch (e: unknown) {
      if (!active.current) return;
      setCheckoutStatus("error");
      const code = (e as { code?: string } | null)?.code;
      if (code === "PRICE_CHANGED") {
        setError(t("restaurant_totalChanged"));
      } else if (code === "ORDER_CLOSED" || code === "CHECKOUT_CONFLICT") {
        checkoutScope.current = "";
        setPendingOrderId(null);
        await clearPendingCheckout().catch(() => undefined);
        setError(t("restaurant_checkoutExpired"));
      } else {
        setError(e instanceof Error ? e.message : t("restaurant_paymentFailed"));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  if (checkoutStatus === "confirmed") {
    return (
      <RestaurantShell title={t("restaurant_checkout") || "Checkout"} showHeaderAdd={false}>
        <Text style={styles.doneTitle} testID="restaurant-checkout-confirmed">
          {t("restaurant_orderPlaced") || "Request sent"}
        </Text>
        <Text style={styles.muted}>{confirmedLabel}</Text>
        <Text style={styles.note}>{t("restaurant_deliveryManagedByBusiness")}</Text>
        <Pressable
          testID="auto-checkout-2614b014"
          style={styles.btn}
          onPress={() => router.replace("/restaurant/my-orders" as any)}
        >
          <Text style={styles.btnText}>{t("restaurant_myOrdersTitle")}</Text>
        </Pressable>
      </RestaurantShell>
    );
  }

  if (restaurantLoading && !cart) {
    return (
      <RestaurantShell title={t("restaurant_checkout") || "Checkout"} showHeaderAdd={false}>
        <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} testID="restaurant-checkout-loading" />
      </RestaurantShell>
    );
  }

  if (!cart?.lines.length && !pendingOrderId) {
    return (
      <RestaurantShell title={t("restaurant_checkout") || "Checkout"} showHeaderAdd={false}>
        <Text style={styles.muted}>{t("restaurant_cartEmpty") || "Cart empty"}</Text>
      </RestaurantShell>
    );
  }

  return (
    <RestaurantShell
      title={t("restaurant_placeOrderTitle") || "Place order"}
      subtitle={cart?.restaurantName || restaurant?.name}
      showHeaderAdd={false}
    >
      <Text style={styles.note}>{t("restaurant_deliveryManagedByBusiness")}</Text>
      <Text style={styles.note}>{t("restaurant_driverPolicyNote")}</Text>

      {restaurantError ? (
        <View style={styles.bannerErr} testID="restaurant-checkout-restaurant-error">
          <Text style={styles.err}>{restaurantError}</Text>
          <Pressable style={styles.retry} onPress={() => void loadRestaurantAndCart()}>
            <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
          </Pressable>
        </View>
      ) : null}

      {restaurant?.temporarilyClosed ? (
        <Text style={styles.err} testID="restaurant-checkout-closed">
          {t("restaurant_temporarilyClosed") || "This restaurant is temporarily closed."}
        </Text>
      ) : null}

      <View style={styles.row}>
        <Pressable
          testID="auto-checkout-fcda551b"
          disabled={submitting || !canPickup}
          style={[styles.ful, cart?.fulfillment === "pickup" && styles.fulOn, !canPickup && styles.disabled]}
          onPress={() => void updateFulfillment("pickup")}
        >
          <Text style={[styles.fulText, cart?.fulfillment === "pickup" && styles.fulTextOn]}>
            {t("restaurant_pickup") || "Pickup"}
          </Text>
        </Pressable>
        <Pressable
          testID="auto-checkout-cc5d3a14"
          disabled={submitting || !canDelivery}
          style={[styles.ful, cart?.fulfillment === "delivery" && styles.fulOn, !canDelivery && styles.disabled]}
          onPress={() => void updateFulfillment("delivery")}
        >
          <Text style={[styles.fulText, cart?.fulfillment === "delivery" && styles.fulTextOn]}>
            {t("restaurant_delivery") || "Delivery"}
          </Text>
        </Pressable>
      </View>

      {cart?.fulfillment === "delivery" && (
        <TextInput
          editable={!submitting}
          maxLength={500}
          value={cart.deliveryAddress}
          onChangeText={(v) => {
            void setCartMeta({ deliveryAddress: v }).then(setCart);
          }}
          placeholder={t("restaurant_deliveryAddress") || "Delivery address"}
          placeholderTextColor={T.muted}
          style={styles.input}
          testID="restaurant-checkout-address"
        />
      )}

      <TextInput
        editable={!submitting}
        maxLength={1000}
        value={cart?.specialInstructions || ""}
        onChangeText={(v) => {
          void setCartMeta({ specialInstructions: v }).then(setCart);
        }}
        placeholder={t("restaurant_orderNotesPlaceholder") || "Order notes"}
        placeholderTextColor={T.muted}
        style={[styles.input, { minHeight: 72 }]}
        multiline
      />

      {orderLines.map((line, index) => (
        <View key={index}>
          <Text style={styles.note}>{line.quantity} × {line.name} {line.optionLabels?.join(", ")}</Text>
          {line.notes?.trim() ? <Text style={styles.note}>{line.notes}</Text> : null}
        </View>
      ))}

      {cart?.fulfillment === "delivery" && !validDeliveryFee ? (
        <View style={styles.bannerErr} testID="restaurant-checkout-fee-error">
          <Text style={styles.err}>
            {t("restaurant_deliveryFeeUnknown")
              || "Impossible de calculer les frais de livraison."}
          </Text>
          <Pressable style={styles.retry} onPress={() => void loadRestaurantAndCart()}>
            <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
          </Pressable>
        </View>
      ) : totals ? (
        <>
          <Text style={styles.total} testID="restaurant-checkout-total">
            {t("restaurant_total") || "Total"}: {formatMoney(totals.total, totals.currency)}
          </Text>
          {cart?.fulfillment === "delivery" ? (
            <Text style={styles.muted}>
              {t("restaurant_deliveryFee") || "Delivery"}:{" "}
              {formatMoney(totals.deliveryFee, totals.currency)}
            </Text>
          ) : null}
          <Text style={styles.muted}>{t("restaurant_commissionZero") || "Flexa commission: $0.00"}</Text>
        </>
      ) : null}

      {error ? (
        <Text
          style={styles.err}
          testID={
            checkoutStatus === "payment_canceled"
              ? "restaurant-checkout-payment-canceled"
              : checkoutStatus === "payment_failed"
                ? "restaurant-checkout-payment-failed"
                : checkoutStatus === "payment_pending"
                  ? "restaurant-checkout-payment-pending"
                  : "restaurant-checkout-error"
          }
        >
          {error}
        </Text>
      ) : null}

      {pendingOrderId && (checkoutStatus === "payment_canceled" || checkoutStatus === "payment_failed" || checkoutStatus === "payment_pending") ? (
        <Text style={styles.muted} testID="restaurant-checkout-pending-order">
          {t("restaurant_pendingOrder") || "Pending order"} #{pendingOrderId}
        </Text>
      ) : null}

      <Pressable
        testID="auto-checkout-acaf6e62"
        accessibilityRole="button"
        style={[styles.btn, !canSubmit && styles.disabled]}
        disabled={!canSubmit}
        onPress={() => void submit()}
      >
        {submitting ? (
          <ActivityIndicator color={T.white} />
        ) : (
          <Text style={styles.btnText}>
            {pendingOrderId
              && (checkoutStatus === "payment_canceled" || checkoutStatus === "payment_failed")
              ? (t("restaurant_retryPayment") || "Retry payment")
              : (t("restaurant_placeOrder") || "Confirmer la commande")}
            {totals ? ` — ${formatMoney(totals.total, totals.currency)}` : ""}
          </Text>
        )}
      </Pressable>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 12, color: T.accent, marginBottom: 6, lineHeight: 17 },
  row: { flexDirection: "row", gap: 8, marginVertical: 10 },
  ful: {
    flex: 1,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingVertical: 14,
    alignItems: "center",
  },
  fulOn: { backgroundColor: "rgba(0,88,59,0.12)", borderColor: T.accent },
  fulText: { fontWeight: "800", color: T.ink },
  fulTextOn: { color: T.accent },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    color: T.ink,
    marginBottom: 10,
  },
  total: { fontWeight: "900", fontSize: 16, color: T.ink, marginTop: 8 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  btn: {
    marginTop: 16,
    backgroundColor: T.accent,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    minHeight: 48,
    justifyContent: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  disabled: { opacity: 0.45 },
  err: { color: "#b91c1c", marginTop: 8, fontWeight: "700" },
  bannerErr: {
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    gap: 8,
  },
  retry: {
    alignSelf: "flex-start",
    backgroundColor: T.white,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  retryText: { fontWeight: "800", color: T.accent },
  doneTitle: { fontSize: 18, fontWeight: "900", color: T.ink, marginBottom: 8 },
});
