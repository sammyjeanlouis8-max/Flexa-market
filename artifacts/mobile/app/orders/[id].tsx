import { Alert } from "@/lib/actionAlert";
import {Handoff} from "@/components/Handoff";
import { OrderAftercare } from "@/components/orders/OrderAftercare";
import { useScreenText } from "@/hooks/useScreenText";
/**
 * Native Order Details — GET /api/orders/:id
 * Haiti domestic = Livrezon / FM driver (PIN).
 * Dominican company = carrier company chosen at checkout + tracking via ship.
 * Other countries = carrier + trackingNumber via registerOrderTracking.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  confirmDelivery,
  fetchCarriers,
  fetchOrderDetail,
  fetchOrderTracking,
  registerOrderTracking,
  shipOrder,
  chooseOrderFulfillment,
  updatePickupStatus,
  type CarrierTracking,
  type OrderDetail,
} from "@/lib/ordersApi";
import { createConversation } from "@/lib/chatApi";
import { FulfillmentChoiceCard } from "@/components/orders/FulfillmentChoiceCard";
import { BuyerPickupCard } from "@/components/orders/BuyerPickupCard";
import { SellerPickupCard } from "@/components/orders/SellerPickupCard";
import { createReview } from "@/lib/reviewsApi";
import {
  formatDate,
  formatMoney,
  listStatusLabel,
  orderRef,
} from "@/lib/orderUi";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

const DOMINICAN_COMPANY_CARRIERS = ["Domex / Enviamex", "Vimenpaq", "Caribe Pack"];

function isHaitiListing(order: OrderDetail): boolean {
  return !!(order.isHaiti || order.listingCountry === "Haiti");
}

function isDominicanCompany(order: OrderDetail): boolean {
  const method = String(order.deliveryMethod || "");
  return (
    order.listingCountry === "Dominican Republic" &&
    !order.isHaiti &&
    DOMINICAN_COMPANY_CARRIERS.some((c) => method === c || method.includes(c.split(" ")[0]!))
  );
}

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  return <OrderContent key={JSON.stringify([user?.id, id])} id={id} />;
}

function OrderContent({ id }: { id: string }) {
  const generation = useRef(0);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const tr = useScreenText();
  const { token, isLoading: authLoading } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [tracking, setTracking] = useState<CarrierTracking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [shipping, setShipping] = useState(false);
  const [shipMode, setShipMode] = useState<"fm" | "personal">("fm");
  const [vehicleType, setVehicleType] = useState<"motorcycle" | "car">("motorcycle");
  const [deliveryDescription, setDeliveryDescription] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [carriers, setCarriers] = useState<string[]>([]);
  const [rating, setRating] = useState("5");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [reviewDone, setReviewDone] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token || !id) return;
      const current = ++generation.current;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const detail = await fetchOrderDetail(id, { token });
        if (current !== generation.current) return;
        setOrder(detail);
        if (detail.trackingNumber && !detail.haitiPinConfirmation) {
          const tr = await fetchOrderTracking(id, { token });
          if (current !== generation.current) return;
          setTracking(tr);
        } else {
          setTracking(null);
        }
        if (
          detail.isSeller &&
          detail.orderStatus === "ready_to_ship" &&
          !isHaitiListing(detail)
        ) {
          const list = await fetchCarriers();
          if (current !== generation.current) return;
          setCarriers(list.length ? list : ["UPS", "FedEx", "DHL", "USPS", "Other"]);
          if (isDominicanCompany(detail) && detail.deliveryMethod) {
            setCarrier(detail.deliveryMethod);
          }
        }
      } catch (e) {
        if (current !== generation.current) return;
        setOrder(null);
        setError(e instanceof Error ? e.message : t("market_orderLoadFailed"));
      } finally {
        if (current === generation.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, id, t],
  );

  useEffect(() => {
    if (!authLoading && !token) {
      router.replace("/auth/login");
      return;
    }
    if (token) void load("initial");
    return () => { generation.current++; };
  }, [authLoading, token, load, router]);

  const onConfirm = async () => {
    if (!token || !id) return;
    setConfirming(true);
    try {
      const result = await confirmDelivery(id, { token });
      if (!result.ok) {
        Alert.alert(t("market_couldNotConfirm"), result.error ?? t("common_retry"));
        return;
      }
      await load("refresh");
    } finally {
      setConfirming(false);
    }
  };

  const companyChosen = order?.fulfillmentChoice === "company";
  const [fulfillBusy, setFulfillBusy] = useState(false);
  const [fulfillError, setFulfillError] = useState<string | null>(null);
  const [pickupBusy, setPickupBusy] = useState(false);
  const isPickup = order?.deliveryType === "pickup" || order?.deliveryMethod === "pickup";
  const awaitingChoice =
    !!order &&
    order.isSeller &&
    order.orderStatus === "ready_to_ship" &&
    !isPickup &&
    order.deliveryMethod !== "self_delivery" &&
    !order.hasHandoff &&
    !companyChosen;
  const handoff = !!order && (order.hasHandoff || order.deliveryMethod==="self_delivery" && order.orderStatus==="ready_to_ship");
  const haitiShip =
    !!order &&
    order.isSeller &&
    order.orderStatus === "ready_to_ship" &&
    order.deliveryType !== "pickup" &&
    isHaitiListing(order) &&
    !isDominicanCompany(order) &&
    companyChosen;

  const dominicanShip =
    !!order &&
    order.isSeller &&
    order.orderStatus === "ready_to_ship" &&
    order.deliveryType !== "pickup" &&
    isDominicanCompany(order) &&
    companyChosen;

  const carrierShip =
    !!order &&
    order.isSeller &&
    order.orderStatus === "ready_to_ship" &&
    order.deliveryType !== "pickup" &&
    !isHaitiListing(order) &&
    !isDominicanCompany(order) &&
    companyChosen;

  const onChooseFulfillment = async (mode: "self" | "company") => {
    if (!token || !id) return;
    setFulfillBusy(true);
    setFulfillError(null);
    try {
      await chooseOrderFulfillment(Number(id), mode, { token });
      await load("refresh");
    } catch (e) {
      setFulfillError(e instanceof Error ? e.message : t("fulfillment.retry"));
    } finally {
      setFulfillBusy(false);
    }
  };

  const onPickupUpdate = async (status: "en_route" | "arrived" | "collected") => {
    if (!token || !id) return;
    setPickupBusy(true);
    try {
      await updatePickupStatus(Number(id), status, { token });
      await load("refresh");
    } catch (e) {
      Alert.alert(t("fulfillment.pickup"), e instanceof Error ? e.message : t("fulfillment.retry"));
    } finally {
      setPickupBusy(false);
    }
  };

  const openOrderChat = async () => {
    if (!token || !order) return;
    try {
      const conv = await createConversation(
        { listingId: order.listing.id, sellerId: order.merchant.id, orderId: order.orderId },
        { token },
      );
      router.push(`/chat/${conv.id}`);
    } catch (e) {
      Alert.alert("Chat", e instanceof Error ? e.message : t("fulfillment.retry"));
    }
  };

  const onShipHaiti = async () => {
    if (!token || !id) return;
    if (!deliveryDescription.trim()) {
      Alert.alert(t("market_descriptionRequired"), t("market_describePackage"));
      return;
    }
    if (shipMode === "personal" && !driverPhone.trim()) {
      Alert.alert(t("market_phoneRequired"), t("market_enterDriverPhone"));
      return;
    }
    setShipping(true);
    try {
      const result = await shipOrder(
        id,
        {
          deliveryDescription: deliveryDescription.trim(),
          useFmDriver: shipMode === "fm",
          vehicleType: shipMode === "fm" ? vehicleType : undefined,
          driverPhone: shipMode === "personal" ? driverPhone.trim() : undefined,
        },
        { token },
      );
      if (!result.ok) {
        Alert.alert(t("market_couldNotShip"), result.error ?? t("common_retry"));
        return;
      }
      Alert.alert(
        shipMode === "fm" ? t("market_fmDriverRequested") : t("market_markedShipped"),
        shipMode === "fm" ? t("market_fmDriverHint") : t("market_buyerNotified"),
      );
      setDeliveryDescription("");
      setDriverPhone("");
      await load("refresh");
    } finally {
      setShipping(false);
    }
  };

  const onShipDominican = async () => {
    if (!token || !id || !order) return;
    const c = (carrier || order.deliveryMethod || "").trim();
    const tn = trackingNumber.trim();
    if (!c || !tn) {
      Alert.alert(t("market_carrierTrackingRequired"), t("market_carrierTrackingHint"));
      return;
    }
    setShipping(true);
    try {
      const result = await shipOrder(
        id,
        { carrier: c, trackingNumber: tn, deliveryDescription: tn },
        { token },
      );
      if (!result.ok) {
        Alert.alert(t("market_couldNotShip"), result.error ?? t("common_retry"));
        return;
      }
      Alert.alert(t("market_markedShipped"), `${c} · ${tn}`);
      setTrackingNumber("");
      await load("refresh");
    } finally {
      setShipping(false);
    }
  };

  const onShipCarrier = async () => {
    if (!token || !id) return;
    const c = carrier.trim();
    const tn = trackingNumber.trim();
    if (!c || !tn) {
      Alert.alert(t("market_carrierTrackingRequired"), t("market_carrierTrackingHint"));
      return;
    }
    setShipping(true);
    try {
      const result = await registerOrderTracking(id, { carrier: c, trackingNumber: tn }, { token });
      if (!result.ok) {
        Alert.alert(t("market_couldNotShip"), result.error ?? t("common_retry"));
        return;
      }
      Alert.alert(t("market_markedShipped"), `${c} · ${tn}`);
      setTrackingNumber("");
      await load("refresh");
    } finally {
      setShipping(false);
    }
  };

  const canLeaveReview = useMemo(() => {
    if (!order || !order.isBuyer || reviewDone) return false;
    return (
      order.orderStatus === "delivered" ||
      order.orderStatus === "completed" ||
      !!order.deliveredAt ||
      order.escrowReleased
    );
  }, [order, reviewDone]);

  const onReview = async () => {
    if (!token || !order) return;
    const r = Math.max(1, Math.min(5, Number(rating) || 5));
    if (!reviewComment.trim()) {
      Alert.alert(t("market_reviewCommentRequired"), t("market_reviewCommentHint"));
      return;
    }
    setReviewing(true);
    try {
      await createReview(
        {
          sellerId: order.merchant.id,
          listingId: order.listing.id,
          orderId: order.orderId,
          rating: r,
          comment: reviewComment.trim(),
        },
        { token },
      );
      setReviewDone(true);
      Alert.alert(t("market_reviewSubmitted"));
    } catch (e) {
      Alert.alert(t("market_reviewFailed"), e instanceof Error ? e.message : t("common_retry"));
    } finally {
      setReviewing(false);
    }
  };

  const status = order
    ? listStatusLabel({
        orderStatus: order.orderStatus,
        deliveryStatus: order.fmDelivery?.status ?? null,
        trackingStatus: order.trackingStatus,
      })
    : null;

  const pin =
    order?.isBuyer &&
    order.haitiPinConfirmation &&
    order.fmDelivery?.verificationCode
      ? order.fmDelivery.verificationCode
      : null;

  const img = order?.listing?.images?.[0] ?? null;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          hitSlop={4}
          testID="order-back"
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={tr("Back")}
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/orders")
          }
        >
          <Feather name="arrow-left" size={22} color={FOREST_DARK} />
        </Pressable>
        <Text style={styles.topTitle}>{t("market_orderDetails")}</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading || authLoading ? (
        <ActivityIndicator color={FOREST} style={{ marginTop: 48 }} />
      ) : error || !order ? (
        <View style={styles.centered}>
          <Text style={styles.error}>{error ?? t("market_orderNotFound")}</Text>
          <Pressable testID="order-retry" style={styles.primaryBtnForest} onPress={() => load("initial")}>
            <Text style={styles.primaryBtnText}>{t("common_retry")}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            padding: 16,
            paddingBottom: insets.bottom + 40,
            gap: 12,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load("refresh")}
              tintColor={FOREST}
            />
          }
        >
          <LinearGradient
            colors={[FOREST, FOREST_DARK]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <Text style={styles.heroEyebrow}>{t("market_orderDetails")}</Text>
            <View style={styles.heroRow}>
              {img ? (
                <Image source={{ uri: img }} style={styles.heroThumb} contentFit="cover" />
              ) : (
                <View style={[styles.heroThumb, styles.thumbEmpty]}>
                  <Feather name="package" size={22} color="rgba(255,255,255,0.7)" />
                </View>
              )}
              <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {order.listing.title}
                </Text>
                <Text style={styles.heroMeta}>
                  {order.orderRef || orderRef(order.orderId)} · {formatDate(order.createdAt)}
                </Text>
                <Text style={styles.heroPrice}>{formatMoney(order.amount, order.currency)}</Text>
              </View>
            </View>
            {status ? (
              <View style={styles.heroPill}>
                <Feather name="activity" size={13} color={FOREST_DARK} />
                <Text style={styles.heroPillText}>{tr(status.label)}</Text>
              </View>
            ) : null}
            <Pressable testID="order-view-product" style={styles.heroLink} onPress={() => router.push(`/listing/${order.listing.id}`)}>
              <Text style={styles.heroLinkText}>{t("market_viewProduct")}</Text>
              <Feather name="external-link" size={14} color={MINT} />
            </Pressable>
          </LinearGradient>

          <View style={styles.card}>
            <Text style={styles.section}>{t("market_payment")}</Text>
            <Text style={styles.line}>
              {t("market_method")}: {order.paymentMethod === "wallet" ? tr("Card / Stripe") : order.paymentMethod ?? "—"}
            </Text>
            <Text style={styles.line}>
              {t("market_status")}: {order.paymentStatus ?? "—"}
            </Text>
          </View>

          {isPickup && order.isBuyer ? (
            <BuyerPickupCard
              sellerCity={order.listingCity}
              orderStatus={order.orderStatus}
              busy={pickupBusy}
              onMessage={() => void openOrderChat()}
              onUpdate={(status) => void onPickupUpdate(status)}
            />
          ) : null}
          {isPickup && order.isSeller ? (
            <SellerPickupCard
              buyerCity={order.shipTo.city}
              orderStatus={order.orderStatus}
              onMessage={() => void openOrderChat()}
            />
          ) : null}
          {!isPickup ? (
          <View style={styles.card}>
            <Text style={styles.section}>{t("market_shipping")}</Text>
            <Text style={styles.hint}>
              {isHaitiListing(order) && !isDominicanCompany(order)
                ? t("market_deliveryRuleHaiti")
                : t("market_deliveryRuleCarrier")}
            </Text>
            {awaitingChoice ? (
              <Text style={styles.line}>
                {[order.shipTo.city, order.shipTo.region, order.shipTo.country ?? order.listingCountry].filter(Boolean).join(", ") || "—"}
              </Text>
            ) : (
              <>
                <Text style={styles.line}>
                  {[order.shipTo.name, order.shipTo.phone].filter(Boolean).join(" · ") || "—"}
                </Text>
                <Text style={styles.line}>
                  {[
                    order.shipTo.street,
                    order.shipTo.city,
                    order.shipTo.region,
                    order.shipTo.zip,
                    order.shipTo.country ?? order.listingCountry,
                  ]
                    .filter(Boolean)
                    .join(", ") || "—"}
                </Text>
              </>
            )}
            {order.deliveryMethod ? (
              <Text style={styles.line}>
                {t("market_method")}: {order.deliveryMethod}
              </Text>
            ) : null}
          </View>
          ) : null}

          {awaitingChoice ? (
            <FulfillmentChoiceCard
              buyerCity={order.shipTo.city}
              listingCity={order.listingCity}
              distanceKm={order.sellerDistanceKm}
              haiti={isHaitiListing(order)}
              busy={fulfillBusy}
              error={fulfillError}
              onSelf={() => void onChooseFulfillment("self")}
              onCompany={() => void onChooseFulfillment("company")}
            />
          ) : null}

          {handoff?<Handoff id={order.orderId} refresh={()=>void load("refresh")}/>:null}
          {!handoff && pin ? (
            <View style={[styles.card, styles.pinCard]} testID="order-haiti-pin">
              <Text style={styles.section}>{t("market_haitiPin")}</Text>
              <Text style={styles.pin}>{pin}</Text>
              <Text style={styles.muted}>{t("market_haitiPinHint")}</Text>
            </View>
          ) : null}

          {!handoff && haitiShip ? (
            <View style={styles.card} testID="order-ship-haiti">
              <Text style={styles.section}>{t("market_shipOrder")}</Text>
              <Text style={styles.muted}>{t("market_shipHaitiHint")}</Text>
              <View style={styles.modeRow}>
                <Pressable
                  style={[styles.modeBtn, shipMode === "fm" && styles.modeBtnOn]}
                  onPress={() => setShipMode("fm")}
                  testID="ship-mode-fm"
                >
                  <Text style={[styles.modeText, shipMode === "fm" && styles.modeTextOn]}>
                    {t("market_fmDriver")}
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.modeBtn, shipMode === "personal" && styles.modeBtnOn]}
                  onPress={() => setShipMode("personal")}
                  testID="ship-mode-personal"
                >
                  <Text style={[styles.modeText, shipMode === "personal" && styles.modeTextOn]}>
                    {t("market_personalDriver")}
                  </Text>
                </Pressable>
              </View>
              {shipMode === "fm" ? (
                <View style={styles.modeRow}>
                  {(["motorcycle", "car"] as const).map((v) => (
                    <Pressable
                      key={v}
                      style={[styles.modeBtn, vehicleType === v && styles.modeBtnOn]}
                      onPress={() => setVehicleType(v)}
                    >
                      <Text style={[styles.modeText, vehicleType === v && styles.modeTextOn]}>
                        {v === "motorcycle" ? t("market_motorcycle") : t("market_car")}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <TextInput
                  style={styles.input}
                  value={driverPhone}
                  onChangeText={setDriverPhone}
                  placeholder={t("market_driverPhonePlaceholder")}
                  placeholderTextColor="#94A3B8"
                  keyboardType="phone-pad"
                  testID="ship-driver-phone"
                />
              )}
              <TextInput
                style={[styles.input, styles.textarea]}
                value={deliveryDescription}
                onChangeText={setDeliveryDescription}
                placeholder={t("market_packageDescription")}
                placeholderTextColor="#94A3B8"
                multiline
                textAlignVertical="top"
                testID="ship-description"
              />
              <Pressable
                style={[styles.primaryBtn, shipping && { opacity: 0.7 }]}
                onPress={() => void onShipHaiti()}
                disabled={shipping}
                testID="request-fm-driver"
              >
                {shipping ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {shipMode === "fm" ? t("market_requestFmDriver") : t("market_shipPersonal")}
                  </Text>
                )}
              </Pressable>
            </View>
          ) : null}

          {!handoff && dominicanShip ? (
            <View style={styles.card} testID="order-ship-dominican">
              <Text style={styles.section}>{t("market_shipOrder")}</Text>
              <Text style={styles.muted}>{t("market_shipDominicanHint")}</Text>
              <Text style={styles.line}>
                {t("market_carrier")}: {carrier || order.deliveryMethod}
              </Text>
              <TextInput
                style={styles.input}
                value={trackingNumber}
                onChangeText={setTrackingNumber}
                placeholder={t("market_trackingNumber")}
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
                testID="market-tracking-input"
              />
              <Pressable
                style={[styles.primaryBtn, shipping && { opacity: 0.7 }]}
                onPress={() => void onShipDominican()}
                disabled={shipping}
                testID="market-ship-dominican-btn"
              >
                {shipping ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>{t("market_shipWithTracking")}</Text>
                )}
              </Pressable>
            </View>
          ) : null}

          {!handoff && carrierShip ? (
            <View style={styles.card} testID="order-ship-carrier">
              <Text style={styles.section}>{t("market_shipOrder")}</Text>
              <Text style={styles.muted}>{t("market_shipCarrierHint")}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 4 }}>
                <View style={styles.modeRow}>
                  {carriers.map((c) => (
                    <Pressable
                      key={c}
                      style={[styles.chip, carrier === c && styles.chipOn]}
                      onPress={() => setCarrier(c)}
                      testID={`market-carrier-${c.replace(/\s+/g, "-").toLowerCase()}`}
                    >
                      <Text style={[styles.chipText, carrier === c && styles.chipTextOn]}>{c}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
              <TextInput
                style={styles.input}
                value={carrier}
                onChangeText={setCarrier}
                placeholder={t("market_carrierCompany")}
                placeholderTextColor="#94A3B8"
                testID="market-carrier-input"
              />
              <TextInput
                style={styles.input}
                value={trackingNumber}
                onChangeText={setTrackingNumber}
                placeholder={t("market_trackingNumber")}
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
                testID="market-tracking-input"
              />
              <Pressable
                style={[styles.primaryBtn, shipping && { opacity: 0.7 }]}
                onPress={() => void onShipCarrier()}
                disabled={shipping}
                testID="market-ship-carrier-btn"
              >
                {shipping ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>{t("market_shipWithTracking")}</Text>
                )}
              </Pressable>
            </View>
          ) : null}

          {order.fmDelivery ? (
            <View style={styles.card}>
              <Text style={styles.section}>{t("market_flexaDelivery")}</Text>
              <Text style={styles.line}>
                {t("market_status")}: {order.fmDelivery.status ?? "—"}
              </Text>
              {order.fmDelivery.trackingNumber ? (
                <Text style={styles.line}>{order.fmDelivery.trackingNumber}</Text>
              ) : null}
              <Pressable
                testID="order-live-tracking"
                style={styles.secondaryBtn}
                onPress={() => {
                  const deliveryId = String(order.fmDelivery!.id || "");
                  if (/^[1-9]\d*$/.test(deliveryId)) {
                    router.push({
                      pathname: "/delivery-tracking",
                      params: { id: deliveryId },
                    });
                  } else if (order.fmDelivery?.trackingNumber) {
                    router.push({
                      pathname: "/track/[trackingNumber]",
                      params: { trackingNumber: order.fmDelivery.trackingNumber },
                    });
                  } else {
                    router.push("/track");
                  }
                }}
              >
                <Text style={styles.secondaryBtnText}>{t("market_liveTracking")}</Text>
              </Pressable>
              {order.fmDelivery.trackingNumber ? (
                <Pressable
                  testID="order-public-tracking"
                  style={[styles.secondaryBtn, { marginTop: 8 }]}
                  onPress={() =>
                    router.push({
                      pathname: "/track/[trackingNumber]",
                      params: { trackingNumber: order.fmDelivery!.trackingNumber! },
                    })
                  }
                >
                  <Text style={styles.secondaryBtnText}>{t("market_trackShipment") || "Track Shipment"}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {order.trackingNumber ? (
            <View style={styles.card} testID="order-carrier-tracking">
              <Text style={styles.section}>{t("market_carrierTracking")}</Text>
              <Text style={styles.line}>
                {order.carrier ?? t("market_carrier")} · {order.trackingNumber}
              </Text>
              <Text style={styles.line}>
                {t("market_status")}: {order.trackingStatus ?? tracking?.status ?? "—"}
              </Text>
              {tracking?.checkpoints?.slice(0, 5).map((c, i) => (
                <Text key={i} style={styles.muted}>
                  {[c.time, c.location, c.message || c.status].filter(Boolean).join(" · ")}
                </Text>
              ))}
            </View>
          ) : null}

          {!handoff && order.isBuyer &&
          !["delivered", "completed", "cancelled", "return_refunded"].includes(order.orderStatus) &&
          (order.fmDelivery?.status === "arrived" ||
            order.trackingStatus === "delivered" ||
            order.orderStatus === "shipped") ? (
            <Pressable
              testID="order-confirm-delivery"
              style={[styles.primaryBtn, confirming && { opacity: 0.7 }]}
              onPress={onConfirm}
              disabled={confirming}
            >
              {confirming ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>{t("market_confirmDelivery")}</Text>
              )}
            </Pressable>
          ) : null}

          {token ? <OrderAftercare key={order.orderId} order={order} token={token} onChanged={() => void load("refresh")} /> : null}

          {canLeaveReview ? (
            <View style={styles.card} testID="order-leave-review">
              <Text style={styles.section}>{t("market_leaveReview")}</Text>
              <TextInput
                style={styles.input}
                value={rating}
                onChangeText={setRating}
                keyboardType="number-pad"
                placeholder="1-5"
                placeholderTextColor="#94A3B8"
                testID="market-review-rating"
              />
              <TextInput
                style={[styles.input, styles.textarea]}
                value={reviewComment}
                onChangeText={setReviewComment}
                placeholder={t("market_reviewComment")}
                placeholderTextColor="#94A3B8"
                multiline
                testID="market-review-comment"
              />
              <Pressable
                style={[styles.primaryBtn, reviewing && { opacity: 0.7 }]}
                onPress={() => void onReview()}
                disabled={reviewing}
                testID="market-submit-review"
              >
                {reviewing ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>{t("market_submitReview")}</Text>
                )}
              </Pressable>
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  topTitle: { fontSize: 17, fontWeight: "800", color: FOREST_DARK },
  hero: {
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 10,
    marginBottom: 4,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  heroThumb: {
    width: 72,
    height: 72,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  heroTitle: { fontSize: 16, fontWeight: "800", color: "#FFFFFF", lineHeight: 21 },
  heroMeta: { fontSize: 12, color: "rgba(255,255,255,0.8)", fontWeight: "600" },
  heroPrice: { fontSize: 20, fontWeight: "900", color: MINT },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  heroLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 2,
  },
  heroLinkText: { color: MINT, fontWeight: "800", fontSize: 13 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  pinCard: { borderColor: "#FDBA74", backgroundColor: "#FFF7ED" },
  row: { flexDirection: "row", gap: 12 },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  muted: { fontSize: 13, color: "#64748B", lineHeight: 18 },
  hint: { fontSize: 12, color: "#64748B", lineHeight: 17, fontWeight: "600" },
  section: {
    fontSize: 11,
    fontWeight: "800",
    color: FOREST_DARK,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  line: { fontSize: 14, color: "#334155", fontWeight: "600" },
  pin: {
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 4,
    color: "#C2410C",
  },
  primaryBtn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnForest: {
    height: 50,
    borderRadius: 14,
    backgroundColor: FOREST,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  secondaryBtn: {
    marginTop: 4,
    height: 44,
    borderRadius: 12,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { color: FOREST_DARK, fontWeight: "800" },
  modeRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  modeBtn: {
    flex: 1,
    minWidth: 100,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
  },
  modeBtnOn: { backgroundColor: MINT, borderColor: "#A7F3D0" },
  modeText: { fontSize: 13, fontWeight: "800", color: "#64748B" },
  modeTextOn: { color: FOREST_DARK },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#F8FAFC",
  },
  chipOn: { backgroundColor: MINT, borderColor: "#A7F3D0" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  chipTextOn: { color: FOREST_DARK },
  input: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#0F172A",
    backgroundColor: "#fff",
  },
  textarea: { minHeight: 72 },
  centered: { alignItems: "center", padding: 32, gap: 12 },
  error: { color: "#B91C1C", fontWeight: "700", textAlign: "center" },
});
