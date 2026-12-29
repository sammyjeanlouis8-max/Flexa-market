import { sameCheckoutCountry } from "../../../lib/marketplace-policy/delivery-address-suggestions";
/**
 * Native Stripe single-item checkout (physical goods).
 * Prefers PaymentIntent + PaymentSheet (POST /api/stripe/payment-intent).
 * Falls back to hosted Checkout Session URL — never feeds Session client_secret to PaymentSheet.
 */
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { listAddresses, type UserAddress } from "@/lib/addressesApi";
import { StreetAddressInput } from "@/components/StreetAddressInput";
import { isDominicanListingCountry } from "@/lib/checkoutApi";
import { formatCompactAmount } from "@/lib/flexaCurrency";
import { beginOtaBusy, endOtaBusy } from "@/lib/otaBusyGate";
import { fetchListing, type Listing } from "@/lib/api";
import { listingDetailCountryParam } from "@/lib/listingDetailCountry";
import { presentMarketPayment } from "@/lib/marketStripePay";
import {
  createMarketPaymentIntent,
  createStripeCheckoutSession,
  fetchMarketCheckoutQuote,
  type MarketCheckoutQuote,
} from "@/lib/stripeCheckoutApi";

type DeliveryStatus = "idle" | "loading" | "ready" | "error";

export default function StripeCheckoutScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    listingId: listingIdParam,
    quantity: quantityParam,
    offerId: offerParam,
    canceled,
  } = useLocalSearchParams<{
    listingId?: string;
    quantity?: string;
    offerId?: string;
    canceled?: string;
  }>();
  const listingId = Number(listingIdParam);
  const offerId = offerParam === undefined ? undefined : Number(offerParam);
  const quantityRaw = quantityParam === undefined ? 1 : Number(quantityParam);
  const validQuantity =
    Number.isSafeInteger(quantityRaw) && quantityRaw >= 1 && quantityRaw <= 30;
  const quantity = validQuantity ? quantityRaw : 0;

  const { token, user, isLoading: authLoading } = useAuth();
  const { country: marketplaceCountry } = useMarketplace();
  const { trackCheckout, forgetCheckout, ready: cartReady } = useCart();
  const { t, tx } = useLanguage();

  const [listing, setListing] = useState<Listing | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [street, setStreet] = useState("");
  const [apartment, setApartment] = useState("");
  const [city, setCity] = useState(user?.city ?? user?.location ?? "");
  const [region, setRegion] = useState("");
  const [zip, setZip] = useState("");
  const [deliveryMethod,setDeliveryMethod]=useState<string>("");
  const [doorstep,setDoorstep]=useState(false);
  const [unit,setUnit]=useState("");
  const [instructions,setInstructions]=useState("");
  const optionsFor=(item:{country?:string|null,deliveryMethod?:string|null,shippingCarriers?:string[]|null}):[string,string][]=>{
    if(item.deliveryMethod==="self_delivery")return [["self_delivery","Livrezon machann nan"]];
    if(item.country==="Haiti")return [["motorcycle",tx("market_motorcycle","Motorcycle")],["car",tx("market_car","Car")]];
    return (item.shippingCarriers?.length?item.shippingCarriers:item.country==="Dominican Republic"?[]:["Other"]).filter(c=>!["motorcycle","car","bus","self_delivery"].includes(c)).map(c=>[c,c] as [string,string]);
  };
  const [deliveryStatus, setDeliveryStatus] = useState<DeliveryStatus>("idle");
  const [deliveryFee, setDeliveryFee] = useState<number | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [confirmedQuote, setConfirmedQuote] = useState<MarketCheckoutQuote | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const deliveryRequestId = useRef(0);
  const paymentInProgress = useRef(false);
  const editedAddress = useRef(false);
  // A correlation ID for this screen, independent of customer or address data.
  const [checkoutAttemptId] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const cityDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [debouncedCity, setDebouncedCity] = useState(city);

  useEffect(() => {
    if (cityDebounce.current) clearTimeout(cityDebounce.current);
    cityDebounce.current = setTimeout(() => setDebouncedCity(city), 350);
    return () => {
      if (cityDebounce.current) clearTimeout(cityDebounce.current);
    };
  }, [city]);

  useEffect(() => {
    if (!authLoading && !token) router.replace("/auth/login");
  }, [authLoading, token, router]);

  useEffect(() => {
    beginOtaBusy("payment");
    return () => endOtaBusy("payment");
  }, []);

  useEffect(() => {
    if (canceled === "1") {
      Alert.alert(
        t("market_paymentCanceled") || "Checkout canceled",
        t("market_paymentCanceledBody") || "Stripe checkout was canceled. You can try again.",
      );
    }
  }, [canceled, t]);

  useEffect(() => {
    setListing(null);
    setConfirmedQuote(null);
    if (offerId !== undefined && (!Number.isSafeInteger(offerId) || offerId <= 0 || quantity !== 1)) {
      setLoadError("Invalid offer");
      return;
    }
    if (!listingId || !Number.isFinite(listingId)) {
      setLoadError("Missing listing");
      return;
    }
    if (!validQuantity) {
      setLoadError(t("market_invalidQuantity") || "Invalid quantity");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const row = await fetchListing(listingId, {
          country: listingDetailCountryParam(marketplaceCountry, user?.country),
        });
        if (cancelled) return;
        if (row.stockQuantity == null && quantity !== 1) {
          setLoadError(t("market_singleQuantityOnly") || "This listing only allows quantity 1");
          setListing(null);
          return;
        }
        if (row.stockQuantity != null && quantity > row.stockQuantity) {
          setLoadError(t("market_insufficientStock") || "Not enough stock available");
          setListing(null);
          return;
        }
        setListing(row);
        setDeliveryMethod(optionsFor(row)[0]?.[0] ?? "pickup");
        setDoorstep(false);setUnit("");setInstructions("");
        setLoadError(null);
      } catch (e) {
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : "Listing not found");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listingId, offerId, marketplaceCountry, user?.country, quantity, validQuantity, t]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    listAddresses({ token }, "delivery")
      .then((data) => {
        if (!active) return;
        setAddresses(data.addresses);
        if (editedAddress.current) return;
        const eligible = data.addresses.filter(a => sameCheckoutCountry(a.country, listing?.country || user?.country));
        const d = eligible.find(a => a.isDefault) ?? eligible[0];
        if (d) {
          setName(d.fullName);
          setPhone(d.phone);
          setStreet(d.street);
          setApartment(d.apartment ?? "");
          setCity(d.city);
          setRegion(d.region);
          setZip(d.postalCode ?? "");
          if (d.email) setEmail(d.email);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [token, listing?.country, user?.country]);

  const refreshDelivery = useCallback(async () => {
    const requestId = ++deliveryRequestId.current;
    setDeliveryError(null);
    setConfirmedQuote(null);

    if (!token || !listing || !validQuantity) {
      setDeliveryFee(null);
      setDeliveryStatus("idle");
      return;
    }

    if (deliveryMethod === "pickup") {
      // Still fetch authoritative quote for pickup (deliveryFee should be 0).
    } else if (!debouncedCity.trim()) {
      setDeliveryFee(null);
      setDeliveryStatus("idle");
      return;
    }

    setDeliveryStatus("loading");
    setDeliveryFee(null);

    try {
      const quote = await fetchMarketCheckoutQuote(
        {
          listingId: listing.id,
          offerId,
          quantity,
          deliveryMethod,
          shippingCity: debouncedCity.trim() || undefined,
          shippingCountry: listing.country || user?.country || undefined,
          deliveryPickupCity: listing.city || listing.location || undefined,
        },
        { token },
      );

      if (requestId !== deliveryRequestId.current) return;

      if (
        quote.deliveryFee == null
        || !Number.isFinite(Number(quote.deliveryFee))
        || Number(quote.deliveryFee) < 0
      ) {
        throw new Error("INVALID_DELIVERY_QUOTE");
      }

      setDeliveryFee(Number(quote.deliveryFee));
      setConfirmedQuote(quote);
      setDeliveryStatus("ready");
    } catch (error) {
      if (requestId !== deliveryRequestId.current) return;
      setDeliveryFee(null);
      setConfirmedQuote(null);
      setDeliveryStatus("error");
      setDeliveryError(
        error instanceof Error && error.message
          ? (t("market_deliveryFeeUnknown") || "Impossible de calculer les frais de livraison.")
          : (t("market_deliveryFeeUnknown") || "Impossible de calculer les frais de livraison."),
      );
    }
  }, [
    token,
    listing,
    offerId,
    quantity,
    validQuantity,
    debouncedCity,
    deliveryMethod,
    user?.country,
    t,
  ]);

  useEffect(() => {
    void refreshDelivery();
  }, [refreshDelivery]);

  const quoteMatchesSelection = Boolean(
    confirmedQuote
    && listing
    && confirmedQuote.listingId === listing.id
    && confirmedQuote.quantity === quantity
    && deliveryFee !== null
    && Number(confirmedQuote.deliveryFee) === Number(deliveryFee),
  );

  const canPay = Boolean(
    cartReady && token
    && listing
    && validQuantity
    && !submitting
    && deliveryStatus === "ready"
    && deliveryFee !== null
    && (deliveryMethod === "pickup" || debouncedCity.trim() === city.trim())
    && quoteMatchesSelection
    && name.trim()
    && phone.trim()
    && (deliveryMethod === "pickup" || (street.trim() && city.trim())),
  );

  const shippingBody = () => ({
    checkoutAttemptId,
    listingId: listing!.id,
    offerId,
    quantity,
    shippingName: name.trim(),
    shippingPhone: phone.trim(),
    shippingEmail: email.trim() || undefined,
    shippingStreet: deliveryMethod === "self_delivery" ? street.trim() : [street.trim(), apartment.trim()].filter(Boolean).join(", "),
    shippingCity: city.trim(),
    shippingRegion: region.trim() || undefined,
    shippingZip: zip.trim() || undefined,
    shippingCountry: listing!.country || user?.country || undefined,
    ...(deliveryMethod==="self_delivery"?{doorstep,unit: unit.trim() || apartment.trim(),instructions}:{}),
    deliveryFeeUsd: deliveryFee != null && deliveryFee > 0 ? deliveryFee : undefined,
    deliveryMethod,
    deliveryPickupCity: listing!.city || listing!.location || undefined,
  });

  const onPay = async () => {
    if (paymentInProgress.current || !canPay || !token || !listing) return;
    if (!validQuantity) {
      Alert.alert(t("market_invalidQuantity") || "Invalid quantity");
      return;
    }
    if (deliveryMethod !== "pickup" && (!street.trim() || !city.trim())) {
      Alert.alert(t("market_shippingRequired"), t("market_shippingRequiredBody"));
      return;
    }
    if (deliveryMethod === "pickup" && (!name.trim() || !phone.trim())) {
      Alert.alert(t("market_shippingRequired"), t("market_shippingRequiredBody"));
      return;
    }

    paymentInProgress.current = true;
    setSubmitting(true);
    try {
      // Refresh quote right before pay — notify if total changed.
      const latest = await fetchMarketCheckoutQuote(
        {
          listingId: listing.id,
          offerId,
          quantity,
          deliveryMethod,
          shippingCity: city.trim() || undefined,
          shippingCountry: listing.country || user?.country || undefined,
          deliveryPickupCity: listing.city || listing.location || undefined,
        },
        { token },
      );
      if (
        confirmedQuote
        && (Math.abs(Number(latest.total) - Number(confirmedQuote.total)) > 0.009
          || latest.paymentCurrency !== confirmedQuote.paymentCurrency
          || latest.originalUnitPrice !== confirmedQuote.originalUnitPrice
          || latest.deliveryFee !== confirmedQuote.deliveryFee)
      ) {
        setConfirmedQuote(latest);
        setDeliveryFee(Number(latest.deliveryFee));
        Alert.alert(
          t("market_priceChanged") || "Price updated",
          t("market_priceChangedBody")
            || `The payable total is now ${formatCompactAmount(latest.total, latest.paymentCurrency)}. Confirm to continue.`,
        );
        return;
      }
      setConfirmedQuote(latest);
      setDeliveryFee(Number(latest.deliveryFee));

      const verifyOrder = (id?: number) => {
        if (!id) {
          Alert.alert(t("market_paymentPending"), t("market_paymentPendingBody"), [
            { text: t("market_viewOrders"), onPress: () => router.replace("/orders") },
          ]);
          return;
        }
        router.replace({
          pathname: "/checkout-success",
          params: { orderId: String(id), listingId: String(listing.id), quantity: String(quantity), stripe: "1" },
        } as any);
      };
      const body = shippingBody();
      let orderId: number | undefined;
      let clientSecret: string | null = null;
      try {
        const pi = await createMarketPaymentIntent(body, { token });
        clientSecret = pi.clientSecret;
        orderId = pi.orderId;
      } catch {
        clientSecret = null;
      }

      if (clientSecret) {
        if (orderId) await trackCheckout(orderId, listing.id, quantity);
        const result = await presentMarketPayment({
          clientSecret,
          token,
          country: listing.country || user?.country,
          merchantDisplayName: "Flexa Market",
          listingId: listing.id,
        });
        if (result.status === "completed" || result.status === "pending_verification") {
          verifyOrder(orderId);
          return;
        }
        if (orderId) forgetCheckout(orderId, listing.id);
        if (result.status === "canceled") {
          Alert.alert(t("market_paymentCanceled"), t("market_paymentCanceledBody"));
          return;
        }
        if (result.status === "failed") {
          Alert.alert(t("market_checkoutFailed"), result.message);
          return;
        }
      }

      const session = await createStripeCheckoutSession(body, { token });
      if (!session.url) throw new Error(t("market_checkoutNoUrl"));
      const WebBrowser = await import("expo-web-browser");
      if (session.orderId) await trackCheckout(session.orderId, listing.id, quantity);
      await WebBrowser.openBrowserAsync(session.url, {
        enableBarCollapsing: true,
        showInRecents: true,
      });
      verifyOrder(session.orderId);
    } catch (e) {
      const err = e as Error & { code?: string };
      if (err.code === "PAYMENT_METHOD_UNAVAILABLE") {
        Alert.alert(t("market_cardUnavailable"), err.message);
      } else if (err.code === "ANDROID_DIGITAL_PURCHASE_UNAVAILABLE") {
        Alert.alert(t("market_notAvailable"), err.message);
      } else if (err.code === "INSUFFICIENT_STOCK" || err.code === "OUT_OF_STOCK") {
        Alert.alert(t("market_insufficientStock") || "Not enough stock", err.message);
      } else {
        Alert.alert(t("market_checkoutFailed"), err.message || t("market_checkoutFailed"));
      }
    } finally {
      paymentInProgress.current = false;
      setSubmitting(false);
    }
  };

  const dominican = isDominicanListingCountry(listing?.country);
  const unitPrice = Number(confirmedQuote?.originalUnitPrice ?? listing?.price ?? 0) || 0;
  const listingCurrency = listing?.currency || "USD";
  const displayTotal = confirmedQuote
    ? formatCompactAmount(confirmedQuote.total, confirmedQuote.paymentCurrency)
    : null;

  return (
    <View style={styles.root}>
      <AppHeader
        title={t("market_cardCheckout")}
        showBack
        showMenu={false}
        showBell={false}
        showCart={false}
        showProfile={false}
        onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      />

      {!listing && !loadError ? (
        <ActivityIndicator color={colors.flexaGreen} style={{ marginTop: 40 }} />
      ) : loadError || !listing ? (
        <View style={styles.centered}>
          <Text style={styles.error}>{loadError ?? "Listing not found"}</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.heroSummary} testID="stripe-checkout-summary">
            <View style={styles.heroDecorA} />
            <View style={styles.heroDecorB} />
            <Text style={styles.heroEyebrow}>{tx("market_orderTotal", "ORDER TOTAL")}</Text>
            <Text style={styles.heroPrice} testID="stripe-checkout-total">
              {displayTotal
                || (deliveryStatus === "loading" ? "…" : "—")}
            </Text>
            <Text style={styles.summaryTitle} numberOfLines={2}>
              {listing.title}
            </Text>
            <Text style={styles.summaryBreakdown} testID="stripe-checkout-qty">
              {tx("market_unitPrice", "Unit price")}: {formatCompactAmount(unitPrice, listingCurrency)}
              {"\n"}
              {tx("market_qty", "Qty")}: {quantity}
              {"\n"}
              {tx("market_subtotal", "Subtotal")}:{" "}
              {formatCompactAmount(unitPrice * quantity, listingCurrency)}
              {confirmedQuote
                ? `\n${tx("market_delivery", "Delivery")}: ${formatCompactAmount(confirmedQuote.deliveryFee, confirmedQuote.paymentCurrency)}`
                : deliveryStatus === "loading"
                  ? `\n${tx("market_delivery", "Delivery")}…`
                  : ""}
              {confirmedQuote && confirmedQuote.buyerFees > 0
                ? `\n${tx("market_buyerFees", "Buyer fees")}: ${formatCompactAmount(confirmedQuote.buyerFees, confirmedQuote.paymentCurrency)}`
                : ""}
              {confirmedQuote && confirmedQuote.originalCurrency !== confirmedQuote.paymentCurrency
                ? `\n${tx("market_paymentCurrency", "Pay in")} ${confirmedQuote.paymentCurrency}`
                : ""}
            </Text>
          </View>

          {deliveryStatus === "error" ? (
            <View style={styles.deliveryErr} testID="stripe-checkout-delivery-error">
              <Text style={styles.error}>{deliveryError}</Text>
              <Pressable style={styles.retryBtn} onPress={() => void refreshDelivery()}>
                <Text style={styles.retryText}>{t("common_retry") || "Réessayer"}</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.trustStrip}>
            <Feather name="lock" size={14} color={colors.flexaEmerald} />
            <Text style={styles.trustText}>
              {dominican ? t("market_checkoutDominicanNote") : t("market_checkoutSecureNote")}
            </Text>
          </View>

          {addresses.some(a => sameCheckoutCountry(a.country, listing.country || user?.country)) ? (
            <View style={styles.sectionCard}>
              <SectionHeader icon="map-pin" title={tx("market_savedAddresses", "Saved addresses")} />
              {addresses.filter(a => sameCheckoutCountry(a.country, listing.country || user?.country)).slice(0, 3).map((a) => (
                <Pressable
                  testID="auto-stripe-checkout-873cd45a"
                  key={a.id}
                  style={styles.savedRow}
                  onPress={() => {
                    editedAddress.current = true;
                    setName(a.fullName);
                    setPhone(a.phone);
                    setStreet(a.street);
                    setApartment(a.apartment ?? "");
                    setCity(a.city);
                    setRegion(a.region);
                    setZip(a.postalCode ?? "");
                  }}
                >
                  <Text style={styles.savedText} numberOfLines={1}>
                    {a.label || a.fullName} · {a.city}
                  </Text>
                  <Feather name="chevron-right" size={16} color="#94A3B8" />
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.sectionCard}>
            <SectionHeader icon="truck" title={tx("market_shipping", "Shipping")} />
            <Field label={tx("market_fullName", "Full name")} value={name} onChangeText={(value) => { editedAddress.current = true; setName(value); }} />
            <Field
              label={tx("market_phone", "Phone")}
              value={phone}
              onChangeText={(value) => { editedAddress.current = true; setPhone(value); }}
              keyboardType="phone-pad"
            />
            <Field
              label={tx("market_email", "Email")}
              value={email}
              onChangeText={(value) => { editedAddress.current = true; setEmail(value); }}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            {deliveryMethod !== "pickup" ? (
              <>
                <StreetAddressInput label={tx("market_street", "Street")} value={street} country={listing.country || user?.country || ""} token={token}
                  disabled={submitting} onChange={value => { editedAddress.current = true; setStreet(value); }}
                  onSelect={a => { editedAddress.current = true; setStreet(a.street); setCity(a.city); setRegion(a.region); setZip(a.postalCode); }} />
                <Field label={tx("market_apartment", "Apartment / Building (optional)")} value={apartment} onChangeText={value => { editedAddress.current = true; setApartment(value); }} />
                <Field label={tx("market_city", "City")} value={city} onChangeText={(value) => { editedAddress.current = true; setCity(value); }} />
                <Field
                  label={tx("market_region", "Region / state")}
                  value={region}
                  onChangeText={(value) => { editedAddress.current = true; setRegion(value); }}
                />
                <Field label={tx("market_postal", "Postal code")} value={zip} onChangeText={(value) => { editedAddress.current = true; setZip(value); }} />
              </>
            ) : null}
          </View>

          <View style={styles.sectionCard}>
            <SectionHeader icon="navigation" title={tx("market_deliveryMethod", "Delivery method")} />
            {deliveryMethod==="self_delivery" && <>
              <Field label="Nimewo pòt oswa apatman" value={unit} onChangeText={v=>setUnit(v.slice(0,40))}/>
              <Field label="Enstriksyon (pa mete kòd baryè isit la)" value={instructions} onChangeText={v=>setInstructions(v.slice(0,320))}/>
              <Pressable accessibilityRole="checkbox" accessibilityState={{checked:doorstep}} onPress={()=>setDoorstep(v=>!v)} style={{paddingVertical:14}}><Text style={{color:"#126848",fontWeight:"700"}}>{doorstep?"✓ ":"○ "}Mwen otorize depo devan pòt mwen.</Text></Pressable>
              {!doorstep&&<Text>Resevwa pakè a an men avèk kòd ou.</Text>}
            </>}
            <View style={styles.methods}>
              {([...optionsFor(listing),["pickup",tx("market_pickup","Pickup")]] as [string,string][]).map(([key, label]) => (
                <Pressable
                  testID="auto-stripe-checkout-aca13a53"
                  key={key}
                  style={[styles.method, deliveryMethod === key && styles.methodOn]}
                  onPress={() => setDeliveryMethod(key)}
                >
                  <Text style={[styles.methodText, deliveryMethod === key && styles.methodTextOn]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <Pressable
            testID="auto-stripe-checkout-dac0ee9f"
            accessibilityRole="button"
            style={[styles.payBtn, !canPay && styles.disabled]}
            onPress={() => void onPay()}
            disabled={!canPay}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Feather name="credit-card" size={18} color="#fff" />
                <Text style={styles.payBtnText}>
                  {tx("market_confirmPayment", tx("market_payWithCard", "Confirm payment"))}
                  {displayTotal ? ` · ${displayTotal}` : ""}
                </Text>
              </>
            )}
          </Pressable>
          <Text style={styles.footerNote}>{t("market_paymentSheetHint")}</Text>
        </ScrollView>
      )}
    </View>
  );
}

function SectionHeader({ icon, title }: { icon: keyof typeof Feather.glyphMap; title: string }) {
  return (
    <View style={styles.sectionHeadRow}>
      <View style={styles.sectionIcon}>
        <Feather name={icon} size={16} color={colors.flexaGreen} />
      </View>
      <Text style={styles.section}>{title}</Text>
    </View>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  keyboardType?: "default" | "phone-pad" | "email-address";
  autoCapitalize?: "none" | "sentences" | "words";
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <TextInput
        style={styles.input}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholderTextColor="#94A3B8"
        keyboardType={props.keyboardType}
        autoCapitalize={props.autoCapitalize ?? "sentences"}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  centered: { paddingTop: 40, alignItems: "center", paddingHorizontal: 16 },
  error: { color: colors.light.destructive, fontWeight: "600" },
  deliveryErr: {
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    gap: 8,
  },
  retryBtn: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.light.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  retryText: { fontWeight: "800", color: colors.flexaGreen },
  heroSummary: {
    borderRadius: colors.radius + 4,
    padding: 18,
    marginBottom: 12,
    overflow: "hidden",
    backgroundColor: colors.flexaGreenDeep,
  },
  heroDecorA: {
    position: "absolute",
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: "rgba(255,255,255,0.08)",
    top: -28,
    right: -12,
  },
  heroDecorB: {
    position: "absolute",
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.06)",
    bottom: 10,
    left: 16,
  },
  heroEyebrow: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  heroPrice: { color: "#fff", fontSize: 30, fontWeight: "900", marginTop: 4 },
  summaryTitle: { color: "rgba(255,255,255,0.95)", fontSize: 15, fontWeight: "800", marginTop: 10 },
  summaryBreakdown: { color: "rgba(255,255,255,0.78)", fontSize: 13, marginTop: 6, fontWeight: "600", lineHeight: 20 },
  trustStrip: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: colors.flexaEmeraldLight,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 12,
    marginBottom: 12,
  },
  trustText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: "600", color: colors.flexaEmerald },
  sectionCard: {
    backgroundColor: colors.light.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 14,
    marginBottom: 12,
  },
  sectionHeadRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  sectionIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
  },
  section: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.light.text,
    marginBottom: 0,
    marginTop: 0,
  },
  savedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.light.secondary,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.light.border,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 8,
  },
  savedText: { flex: 1, color: colors.light.text, fontWeight: "600", marginRight: 8 },
  field: { marginBottom: 12 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.light.mutedForeground,
    marginBottom: 6,
  },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.light.border,
    backgroundColor: colors.light.card,
    paddingHorizontal: 14,
    color: colors.light.text,
    fontSize: 15,
  },
  methods: { flexDirection: "row", gap: 8 },
  method: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.light.border,
    backgroundColor: colors.light.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  methodOn: { borderColor: colors.flexaGreen, backgroundColor: colors.flexaEmeraldLight },
  methodText: { fontWeight: "700", color: colors.light.mutedForeground, fontSize: 13 },
  methodTextOn: { color: colors.flexaGreenDeep },
  payBtn: {
    height: 52,
    borderRadius: 999,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
  },
  disabled: { opacity: 0.45 },
  payBtnText: { color: colors.light.primaryForeground, fontWeight: "800", fontSize: 15 },
  footerNote: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 17,
    color: colors.light.mutedForeground,
    textAlign: "center",
  },
});
