/**
 * Native multi-step checkout (Stripe-only physical goods):
 * 1) Shipping address  2) Shipping method  3) Payment (Stripe card)  4) Place order
 * Wallet / Card FM / MonCash are not available in store apps.
 * Multi-item carts are paid one listing at a time via hosted Stripe Checkout;
 * remaining selected items stay in the cart for the next session.
 */
import { Feather } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  calculateDeliveryPrice,
  cartHasDominicanItems,
  fetchUserAddresses,
  persistCheckoutAddress,
} from "@/lib/checkoutApi";
import { createStripeCheckoutSession } from "@/lib/stripeCheckoutApi";

type Step = "address" | "shipping" | "payment" | "review";

const STEPS: Step[] = ["address", "shipping", "payment", "review"];

const CHECKOUT_DRAFT_KEY = "flexa_native_checkout_draft_v1";

export default function CheckoutScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { ids } = useLocalSearchParams<{ ids?: string }>();
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const { items, removeItem, clearCart } = useCart();

  const selectedIds = useMemo(() => {
    if (!ids) return new Set(items.map((i) => i.listingId));
    return new Set(
      String(ids)
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => n > 0),
    );
  }, [ids, items]);

  const checkoutItems = useMemo(
    () => items.filter((i) => selectedIds.has(i.listingId)),
    [items, selectedIds],
  );

  const [step, setStep] = useState<Step>("address");
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [city, setCity] = useState(user?.city ?? user?.location ?? "");
  const [street, setStreet] = useState("");
  const [region, setRegion] = useState("");
  const [zip, setZip] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState<"motorcycle" | "car">(
    "motorcycle",
  );
  const [deliveryTotal, setDeliveryTotal] = useState(0);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);

  const payItem = checkoutItems[0] ?? null;
  const remainingCount = Math.max(0, checkoutItems.length - 1);

  const subtotal = useMemo(
    () =>
      Math.round(
        checkoutItems.reduce((s, i) => s + i.price * i.quantity, 0) * 100,
      ) / 100,
    [checkoutItems],
  );
  const paySubtotal = payItem
    ? Math.round(payItem.price * payItem.quantity * 100) / 100
    : 0;
  const estimatedTotal =
    Math.round((paySubtotal + deliveryTotal) * 100) / 100;

  const hasDominican = cartHasDominicanItems(checkoutItems);
  const stepIndex = STEPS.indexOf(step);

  // Prefill from saved addresses; restore draft after network interruption
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const AsyncStorage = (
          await import("@react-native-async-storage/async-storage")
        ).default;
        const draftRaw = await AsyncStorage.getItem(CHECKOUT_DRAFT_KEY);
        if (!cancelled && draftRaw) {
          const draft = JSON.parse(draftRaw) as Record<string, string>;
          if (draft.name) setName(draft.name);
          if (draft.phone) setPhone(draft.phone);
          if (draft.email) setEmail(draft.email);
          if (draft.city) setCity(draft.city);
          if (draft.street) setStreet(draft.street);
          if (draft.region) setRegion(draft.region);
          if (draft.zip) setZip(draft.zip);
          if (draft.deliveryMethod === "car" || draft.deliveryMethod === "motorcycle") {
            setDeliveryMethod(draft.deliveryMethod);
          }
          if (draft.step && STEPS.includes(draft.step as Step)) {
            setStep(draft.step as Step);
          }
        }
      } catch {
        /* draft restore is best-effort */
      }
      const { defaultAddress } = await fetchUserAddresses({ token });
      if (cancelled || !defaultAddress) return;
      setName((v) => v || defaultAddress.fullName);
      setPhone((v) => v || defaultAddress.phone);
      setCity((v) => v || defaultAddress.city);
      setStreet((v) => v || defaultAddress.street || "");
      setRegion((v) => v || defaultAddress.region || "");
      setZip((v) => v || defaultAddress.postalCode || "");
      if (defaultAddress.email) setEmail((v) => v || defaultAddress.email || "");
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Persist checkout draft for network interruption recovery
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const AsyncStorage = (
          await import("@react-native-async-storage/async-storage")
        ).default;
        if (cancelled) return;
        await AsyncStorage.setItem(
          CHECKOUT_DRAFT_KEY,
          JSON.stringify({
            name,
            phone,
            email,
            city,
            street,
            region,
            zip,
            deliveryMethod,
            step,
            ids: Array.from(selectedIds).join(","),
          }),
        );
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [name, phone, email, city, street, region, zip, deliveryMethod, step, selectedIds]);

  const quoteDelivery = useCallback(async () => {
    if (!token || !city.trim() || !payItem) {
      setDeliveryTotal(0);
      return;
    }
    setDeliveryTotal(0);
    try {
      const sellerCity = payItem.city?.trim() || "Port-au-Prince";
      const listingCountry = payItem.country || country || "Haiti";
      const quote = await calculateDeliveryPrice(
        {
          sellerCity,
          buyerCity: city.trim(),
          country: listingCountry,
          method: deliveryMethod,
          listingPriceUsd: payItem.price,
        },
        { token },
      );
      setDeliveryTotal(Math.round(quote.feeUsd * 100) / 100);
    } catch {
      /* preview optional — server recalculates on submit */
    }
  }, [token, city, payItem, country, deliveryMethod]);

  useEffect(() => {
    if (step === "shipping" || step === "review" || step === "payment") {
      void quoteDelivery();
    }
  }, [step, quoteDelivery]);

  useEffect(() => {
    if (!token) {
      router.replace("/auth/login");
    }
  }, [token, router]);

  useEffect(() => {
    if (checkoutItems.length === 0) {
      router.replace("/cart");
    }
  }, [checkoutItems.length, router]);

  const validateAddress = () => {
    if (!name.trim() || !phone.trim() || !city.trim() || !street.trim()) {
      setError("Full name, phone, street, and city are required.");
      return false;
    }
    setError("");
    return true;
  };

  const goNext = () => {
    if (step === "address" && !validateAddress()) return;
    if (hasDominican) {
      setError(
        "Dominican Republic items require individual listing checkout via Stripe.",
      );
      return;
    }
    const next = STEPS[stepIndex + 1];
    if (next) setStep(next);
  };

  const goBack = () => {
    setError("");
    if (stepIndex === 0) {
      router.back();
      return;
    }
    setStep(STEPS[stepIndex - 1]);
  };

  const placeOrder = async () => {
    if (submitLock.current || submitting || !token || !payItem) return;
    if (!validateAddress()) {
      setStep("address");
      return;
    }
    if (hasDominican) {
      setError(
        "Dominican Republic items require individual listing checkout via Stripe.",
      );
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    setError("");
    try {
      void persistCheckoutAddress(
        { token },
        {
          fullName: name.trim(),
          phone: phone.trim(),
          street: street.trim(),
          city: city.trim(),
          region: region.trim() || "N/A",
          country: user?.country || country || "Haiti",
        },
      );

      const session = await createStripeCheckoutSession(
        {
          listingId: payItem.listingId,
          shippingName: name.trim(),
          shippingPhone: phone.trim(),
          shippingEmail: email.trim() || undefined,
          shippingStreet: street.trim(),
          shippingCity: city.trim(),
          shippingRegion: region.trim() || undefined,
          shippingZip: zip.trim() || undefined,
          shippingCountry: payItem.country || user?.country || country || "Haiti",
          deliveryFeeUsd: deliveryTotal,
          deliveryMethod,
          deliveryPickupCity: payItem.city || undefined,
          uiMode: "hosted",
        },
        { token },
      );

      if (!session.url) {
        setError("Stripe did not return a checkout URL. Try again.");
        return;
      }

      // Remove this listing from cart before opening Stripe so a successful
      // return does not allow a duplicate native re-submit of the same line.
      removeItem(payItem.listingId);

      const result = await WebBrowser.openBrowserAsync(session.url, {
        enableBarCollapsing: true,
        showInRecents: true,
      });

      try {
        const AsyncStorage = (
          await import("@react-native-async-storage/async-storage")
        ).default;
        await AsyncStorage.removeItem(CHECKOUT_DRAFT_KEY);
      } catch {
        /* ignore */
      }

      if (result.type === "cancel") {
        setError(
          remainingCount > 0
            ? "Stripe checkout was canceled. Remaining cart items are still selected."
            : "Stripe checkout was canceled. You can try again.",
        );
        return;
      }

      if (remainingCount > 0) {
        router.replace({
          pathname: "/checkout",
          params: {
            ids: checkoutItems
              .slice(1)
              .map((i) => i.listingId)
              .join(","),
          },
        });
        setStep("review");
        setError(
          `Continue Stripe checkout for the remaining ${remainingCount} item(s).`,
        );
        return;
      }

      if (items.length <= 1) clearCart();
      router.replace({
        pathname: "/checkout-success",
        params: {
          orders: JSON.stringify([
            {
              txId: 0,
              sellerId: payItem.sellerId,
              amount: paySubtotal,
              deliveryFee: deliveryTotal,
              title: payItem.title,
            },
          ]),
          deliveryTotal: String(deliveryTotal),
          paymentMethod: "stripe",
          sessionId: session.sessionId,
        },
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Checkout failed. Try again.";
      setError(msg);
    } finally {
      setSubmitting(false);
      submitLock.current = false;
    }
  };

  const stepLabel =
    step === "address"
      ? "Shipping address"
      : step === "shipping"
        ? "Shipping method"
        : step === "payment"
          ? "Payment"
          : "Review & confirm";

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.topBar}>
        <Pressable style={styles.iconBtn} onPress={goBack}>
          <Feather name="arrow-left" size={22} color="#0F172A" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.topTitle}>Checkout</Text>
          <Text style={styles.topSub}>
            Step {stepIndex + 1} of {STEPS.length} · {stepLabel}
          </Text>
        </View>
      </View>

      <View style={styles.progress}>
        {STEPS.map((s, i) => (
          <View
            key={s}
            style={[
              styles.progressDot,
              i <= stepIndex && styles.progressDotOn,
            ]}
          />
        ))}
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: 120,
          gap: 14,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.summaryCard}>
          <Text style={styles.sectionLabel}>Order</Text>
          <Text style={styles.summaryLine}>
            {checkoutItems.length} item(s) · ${subtotal.toFixed(2)}
          </Text>
          {checkoutItems.slice(0, 4).map((i) => (
            <Text key={i.listingId} style={styles.itemLine} numberOfLines={1}>
              {i.quantity}× {i.title}
            </Text>
          ))}
          {checkoutItems.length > 4 ? (
            <Text style={styles.itemLine}>
              +{checkoutItems.length - 4} more
            </Text>
          ) : null}
          {remainingCount > 0 ? (
            <Text style={styles.hint}>
              Stripe processes one physical item per session. You will continue
              with the remaining {remainingCount} item(s) after this payment.
            </Text>
          ) : null}
        </View>

        {step === "address" ? (
          <View style={styles.block}>
            <Text style={styles.sectionLabel}>Shipping address</Text>
            {(
              [
                ["Full name *", name, setName, "name"],
                ["Phone *", phone, setPhone, "phone-pad"],
                ["Email (optional)", email, setEmail, "email-address"],
                ["Street *", street, setStreet, "default"],
                ["City *", city, setCity, "default"],
                ["Region (optional)", region, setRegion, "default"],
                ["Postal code (optional)", zip, setZip, "default"],
              ] as const
            ).map(([label, value, setter, keyboard]) => (
              <View key={label} style={styles.field}>
                <Text style={styles.fieldLabel}>{label}</Text>
                <TextInput
                  value={value}
                  onChangeText={setter}
                  placeholder={label.replace(" *", "").replace(" (optional)", "")}
                  placeholderTextColor="#94A3B8"
                  keyboardType={
                    keyboard === "phone-pad"
                      ? "phone-pad"
                      : keyboard === "email-address"
                        ? "email-address"
                        : "default"
                  }
                  autoCapitalize={
                    keyboard === "phone-pad" || keyboard === "email-address"
                      ? "none"
                      : "words"
                  }
                  style={styles.input}
                />
              </View>
            ))}
          </View>
        ) : null}

        {step === "shipping" ? (
          <View style={styles.block}>
            <Text style={styles.sectionLabel}>Shipping method</Text>
            <Text style={styles.hint}>
              Delivery to {city.trim() || "your city"} · {country}
            </Text>
            {(
              [
                ["motorcycle", "Motorcycle", "Fast local delivery"],
                ["car", "Car", "Larger packages"],
              ] as const
            ).map(([id, title, sub]) => (
              <Pressable
                key={id}
                style={[
                  styles.methodRow,
                  deliveryMethod === id && styles.methodRowOn,
                ]}
                onPress={() => setDeliveryMethod(id)}
              >
                <Feather
                  name={id === "motorcycle" ? "truck" : "box"}
                  size={20}
                  color={deliveryMethod === id ? "#F97316" : "#64748B"}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.methodTitle}>{title}</Text>
                  <Text style={styles.methodSub}>{sub}</Text>
                </View>
                <Feather
                  name={deliveryMethod === id ? "check-circle" : "circle"}
                  size={20}
                  color={deliveryMethod === id ? "#F97316" : "#CBD5E1"}
                />
              </Pressable>
            ))}
            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>Estimated shipping (this item)</Text>
              <Text style={styles.feeValue}>${deliveryTotal.toFixed(2)}</Text>
            </View>
            <Text style={styles.hint}>
              Final shipping is calculated securely on the server at payment.
            </Text>
          </View>
        ) : null}

        {step === "payment" ? (
          <View style={styles.block}>
            <Text style={styles.sectionLabel}>Payment</Text>
            <View style={[styles.methodRow, styles.methodRowOn]}>
              <Feather name="credit-card" size={20} color="#F97316" />
              <View style={{ flex: 1 }}>
                <Text style={styles.methodTitle}>Pay with card (Stripe)</Text>
                <Text style={styles.methodSub}>
                  Secure hosted Stripe Checkout for physical products. Wallet,
                  Card FM, and MonCash are not available in the mobile app.
                </Text>
              </View>
              <Feather name="check-circle" size={20} color="#F97316" />
            </View>
            {payItem ? (
              <Text style={styles.hint}>
                Next charge: {payItem.title} · ${estimatedTotal.toFixed(2)}{" "}
                (product + estimated shipping)
              </Text>
            ) : null}
          </View>
        ) : null}

        {step === "review" ? (
          <View style={styles.block}>
            <Text style={styles.sectionLabel}>Review</Text>
            <Text style={styles.reviewLine}>
              {name} · {phone}
            </Text>
            <Text style={styles.reviewLine}>
              {[street, city, region, zip].filter(Boolean).join(", ")}
            </Text>
            <Text style={styles.reviewLine}>
              {deliveryMethod === "motorcycle" ? "Motorcycle" : "Car"} delivery
            </Text>
            <Text style={styles.reviewLine}>Pay with Stripe card</Text>
            {payItem ? (
              <Text style={styles.reviewLine} numberOfLines={2}>
                Paying now: {payItem.title}
              </Text>
            ) : null}
            <View style={styles.totals}>
              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>This item</Text>
                <Text style={styles.feeValue}>${paySubtotal.toFixed(2)}</Text>
              </View>
              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>Shipping (est.)</Text>
                <Text style={styles.feeValue}>${deliveryTotal.toFixed(2)}</Text>
              </View>
              <View style={styles.feeRow}>
                <Text style={styles.totalLabel}>Estimated charge</Text>
                <Text style={styles.totalValue}>
                  ${estimatedTotal.toFixed(2)}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}
      </ScrollView>

      <View
        style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}
      >
        {step !== "review" ? (
          <Pressable style={styles.primaryBtn} onPress={goNext}>
            <Text style={styles.primaryBtnText}>Continue</Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.primaryBtn, submitting && styles.primaryBtnDisabled]}
            onPress={placeOrder}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryBtnText}>
                Pay with Stripe · ${estimatedTotal.toFixed(2)}
              </Text>
            )}
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  topTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  topSub: { fontSize: 12, color: "#64748B", fontWeight: "600" },
  progress: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 16,
    marginBottom: 4,
  },
  progressDot: {
    flex: 1,
    height: 4,
    borderRadius: 999,
    backgroundColor: "#E2E8F0",
  },
  progressDotOn: { backgroundColor: "#F97316" },
  summaryCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 4,
  },
  block: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#94A3B8",
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  summaryLine: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  itemLine: { fontSize: 13, color: "#64748B" },
  field: { gap: 4 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: "#475569" },
  input: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 12,
    fontSize: 15,
    color: "#0F172A",
  },
  hint: { fontSize: 12, color: "#64748B", lineHeight: 17 },
  methodRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  methodRowOn: {
    borderColor: "#FDBA74",
    backgroundColor: "#FFF7ED",
  },
  methodTitle: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  methodSub: { fontSize: 12, color: "#64748B", marginTop: 2 },
  feeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  feeLabel: { color: "#64748B", fontSize: 13, fontWeight: "600" },
  feeValue: { color: "#0F172A", fontSize: 14, fontWeight: "800" },
  totalLabel: { color: "#0F172A", fontSize: 15, fontWeight: "900" },
  totalValue: { color: "#F97316", fontSize: 18, fontWeight: "900" },
  totals: { gap: 8, marginTop: 4 },
  reviewLine: { fontSize: 14, color: "#334155", fontWeight: "600" },
  error: {
    color: "#B91C1C",
    backgroundColor: "#FEE2E2",
    padding: 12,
    borderRadius: 12,
    fontWeight: "700",
    overflow: "hidden",
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  primaryBtn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: "#F97316",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnDisabled: { opacity: 0.7 },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
});
