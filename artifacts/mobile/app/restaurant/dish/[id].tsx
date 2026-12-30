/**
 * Flexa Restaurant dish page — buy, cart, likes, and comments.
 */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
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
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchDishComments,
  fetchDishOptions,
  fetchDishPage,
  createRestaurantReservation,
  fetchRestaurant,
  formatMoney,
  postDishComment,
  toggleDishLike,
  type DailyMenuItem,
  type DishComment,
  type DishOptionGroup,
  type Restaurant,
} from "@/lib/restaurantApi";
import {
  cartConflictsWithRestaurant,
  clearRestaurantCart,
  getRestaurantCart,
  upsertCartLine,
} from "@/lib/restaurantCart";
import { formatAvailableDays } from "@/lib/restaurantAvailability";
import { localizeDishCategory } from "@/lib/restaurantCountryCuisines";
import { getApiBase } from "@/lib/api";
import { presentRestaurantPayment } from "@/lib/restaurantStripePay";
import { C } from "@/lib/restaurantTheme";
import { useScreenText } from "@/hooks/useScreenText";

function clockLabel(value?: string | null): string {
  const raw = String(value || "").trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return raw;
  const hour = Number(match[1]);
  const minute = match[2];
  if (!Number.isFinite(hour)) return raw;
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = ((hour + 11) % 12) + 1;
  return `${hour12}:${minute} ${suffix}`;
}

function relativeCommentTime(iso: string, lang: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 60) {
    if (lang === "ht") return `${Math.max(1, minutes)} min de sa`;
    if (lang === "fr") return `il y a ${Math.max(1, minutes)} min`;
    if (lang === "es") return `hace ${Math.max(1, minutes)} min`;
    return `${Math.max(1, minutes)} min ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    if (lang === "ht") return `${hours} èdtan de sa`;
    if (lang === "fr") return `il y a ${hours} h`;
    if (lang === "es") return `hace ${hours} h`;
    return `${hours} h ago`;
  }
  const days = Math.round(hours / 24);
  if (lang === "ht") return `${days} jou de sa`;
  if (lang === "fr") return `il y a ${days} jour${days > 1 ? "s" : ""}`;
  if (lang === "es") return `hace ${days} día${days > 1 ? "s" : ""}`;
  return `${days} day${days > 1 ? "s" : ""} ago`;
}

export default function RestaurantDishScreen() {
  const tr = useScreenText();
  const { t, lang } = useLanguage();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browseCountry = user?.country || marketCountry || "Haiti";
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, restaurantId: restaurantIdParam } = useLocalSearchParams<{ id: string; restaurantId?: string }>();
  const itemId = Number(id);
  const restaurantId = Number(restaurantIdParam);

  const [item, setItem] = useState<DailyMenuItem | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [comments, setComments] = useState<DishComment[]>([]);
  const [likeCount, setLikeCount] = useState(0);
  const [liked, setLiked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [cartQty, setCartQty] = useState(0);
  const [cartTotal, setCartTotal] = useState(0);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [galleryWidth, setGalleryWidth] = useState(0);
  const [customize, setCustomize] = useState(false);
  const [buyAfterAdd, setBuyAfterAdd] = useState(false);
  const [groups, setGroups] = useState<DishOptionGroup[]>([]);
  const [selected, setSelected] = useState<Record<number, number[]>>({});
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState(1);
  const [chatBusy, setChatBusy] = useState(false);
  const [reserveOpen, setReserveOpen] = useState(false);
  const [reserveFulfillment, setReserveFulfillment] = useState<"pickup" | "delivery">("pickup");
  const [reservePayFull, setReservePayFull] = useState(false);
  const [reserveAddress, setReserveAddress] = useState("");
  const [reserveBusy, setReserveBusy] = useState(false);

  const refreshCart = useCallback(async () => {
    const cart = await getRestaurantCart();
    if (!cart || Number(cart.restaurantId) !== restaurantId) {
      setCartQty(0);
      setCartTotal(0);
      return;
    }
    setCartQty(cart.lines.reduce((sum, line) => sum + line.quantity, 0));
    setCartTotal(cart.lines.reduce((sum, line) => sum + line.price * line.quantity, 0));
  }, [restaurantId]);

  const load = useCallback(async () => {
    if (!Number.isFinite(itemId) || !Number.isFinite(restaurantId)) {
      setError(tx("restaurant_dishMissing", "This dish is unavailable"));
      return;
    }
    setError(null);
    const [page, venue] = await Promise.all([
      fetchDishPage(restaurantId, itemId, { token, country: browseCountry }),
      fetchRestaurant(restaurantId, { token, country: browseCountry }),
    ]);
    setItem(page.item);
    setLikeCount(page.likeCount);
    setLiked(page.liked);
    setRestaurant(venue);
    setComments(await fetchDishComments(restaurantId, {
      token,
      dailyMenuItemId: page.item.id,
      dishModelId: page.item.dishModelId,
    }));
    await refreshCart();
  }, [itemId, restaurantId, token, browseCountry, refreshCart]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((err: Error) => setError(err.message || tx("restaurant_dishMissing", "This dish is unavailable")))
      .finally(() => setLoading(false));
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void refreshCart();
    }, [refreshCart]),
  );

  const isOpen = !!(restaurant && !restaurant.temporarilyClosed && (restaurant.openNow || restaurant.isOpenNow));
  const published = String(restaurant?.status || "").toLowerCase() === "published";
  const available = !!(item?.orderableNow && !item.soldOut && isOpen && published);
  const photos = useMemo(() => Array.from(new Set((item?.photos || []).filter(Boolean))), [item]);

  function dishPrice(amount: number, currency: string) {
    if (String(currency || "").toUpperCase() === "HTG") return `HTG ${Number(amount).toFixed(2)}`;
    return formatMoney(amount, currency);
  }

  function availabilityText() {
    if (!item) return "";
    const window = [clockLabel(item.availableFrom), clockLabel(item.availableUntil)].filter(Boolean).join(" – ");
    if (available && window) return `${tx("restaurant_availableNow", "Available now")} : ${window}`;
    const rawDays = item.availableWeekdays?.length ? item.availableWeekdays : item.recurringWeekdays;
    const selected = Array.isArray(rawDays)
      ? [...new Set(rawDays.map(Number).filter((day) => day >= 0 && day <= 6))].sort((a, b) => a - b)
      : [];
    const dayText = formatAvailableDays(rawDays, lang);
    const labels = dayText.split(", ");
    const consecutive = selected.length >= 3 && selected.every((day, index) => index === 0 || day === selected[index - 1] + 1);
    const days = consecutive && labels.length === selected.length ? `${labels[0]}–${labels[labels.length - 1]}` : dayText;
    return [days, window].filter(Boolean).join(" · ");
  }

  function displayPhone(phone: string) {
    const digits = phone.replace(/\D/g, "");
    if (digits.length === 8) return `+509 ${digits.slice(0, 2)} ${digits.slice(2, 4)} ${digits.slice(4, 6)} ${digits.slice(6)}`;
    if (digits.length === 11 && digits.startsWith("509")) {
      return `+509 ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)} ${digits.slice(9)}`;
    }
    return phone;
  }

  async function addLine(
    extras?: { optionIds?: number[]; optionLabels?: string[]; priceDelta?: number; notes?: string },
    goCheckout = false,
  ) {
    if (!item || !restaurant) return;
    if (item.soldOut || item.orderableNow === false || !available) {
      Alert.alert(tx("common_error", "Unavailable"), tx("restaurant_notOrderableNow", "Not available right now."));
      return;
    }
    if (await cartConflictsWithRestaurant(restaurant.id)) {
      const replace = await new Promise<boolean>((resolve) => {
        Alert.alert(
          tx("restaurant_replaceCartTitle", "Replace cart?"),
          tx("restaurant_replaceCartBody", "Your cart has items from another restaurant. Replace it?"),
          [
            { text: tx("common_cancel", "Cancel"), style: "cancel", onPress: () => resolve(false) },
            { text: tx("common_continue", "Replace"), style: "destructive", onPress: () => resolve(true) },
          ],
        );
      });
      if (!replace) return;
      await clearRestaurantCart();
    }
    await upsertCartLine(
      { id: restaurant.id, name: restaurant.name },
      {
        dailyMenuItemId: item.id,
        name: item.name,
        price: item.price + (extras?.priceDelta || 0),
        currency: item.currency,
        quantity: Math.max(1, Math.min(99, qty)),
        photo: item.photos?.[0] || null,
        optionIds: extras?.optionIds,
        optionLabels: extras?.optionLabels,
        notes: extras?.notes,
        mode: "order",
      },
    );
    setCustomize(false);
    await refreshCart();
    if (goCheckout) router.push("/restaurant/checkout" as any);
  }

  async function startOrder(goCheckout: boolean) {
    if (!item || !restaurant) return;
    if (!available) {
      Alert.alert(tx("common_error", "Unavailable"), tx("restaurant_notOrderableNow", "Not available right now."));
      return;
    }
    setBuyAfterAdd(goCheckout);
    if (!item.dishModelId) {
      setPending(true);
      try {
        await addLine(undefined, goCheckout);
      } finally {
        setPending(false);
      }
      return;
    }
    setPending(true);
    try {
      const nextGroups = (await fetchDishOptions(restaurant.id, item.dishModelId, { token })).filter((group) => group.options.length > 0);
      if (!nextGroups.length) {
        await addLine(undefined, goCheckout);
        return;
      }
      const initial: Record<number, number[]> = {};
      for (const group of nextGroups) {
        initial[group.id] = group.required
          ? group.options.filter((option) => !option.soldOut && !option.priceDelta).slice(0, Math.max(1, group.minSelect)).map((option) => option.id)
          : [];
      }
      setGroups(nextGroups);
      setSelected(initial);
      setNotes("");
      setCustomize(true);
    } catch {
      Alert.alert(tx("restaurant_optionsFailed", "Could not load options. Try again."));
    } finally {
      setPending(false);
    }
  }

  async function confirmCustomize() {
    for (const group of groups) {
      const picked = selected[group.id] || [];
      if (picked.length < Math.max(group.required ? 1 : 0, group.minSelect)) {
        Alert.alert(group.name, tx("restaurant_requiredChoice", "Choose the required options."));
        return;
      }
    }
    const optionIds: number[] = [];
    const optionLabels: string[] = [];
    let priceDelta = 0;
    for (const group of groups) {
      for (const optionId of selected[group.id] || []) {
        const option = group.options.find((entry) => entry.id === optionId);
        if (!option || option.soldOut) continue;
        optionIds.push(optionId);
        optionLabels.push(option.name);
        priceDelta += Number(option.priceDelta) || 0;
      }
    }
    await addLine({ optionIds, optionLabels, priceDelta, notes: notes.trim() || undefined }, buyAfterAdd);
  }

  function toggleOption(group: DishOptionGroup, optionId: number) {
    setSelected((prev) => {
      const current = prev[group.id] || [];
      if (group.maxSelect > 1) {
        const has = current.includes(optionId);
        let next = has ? current.filter((id) => id !== optionId) : [...current, optionId];
        if (next.length > group.maxSelect) next = next.slice(-group.maxSelect);
        return { ...prev, [group.id]: next };
      }
      return { ...prev, [group.id]: current.includes(optionId) ? [] : [optionId] };
    });
  }

  async function onLike() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    setLikeBusy(true);
    try {
      const next = await toggleDishLike(restaurantId, itemId, { token });
      setLiked(next.liked);
      setLikeCount(next.likeCount);
    } catch (err) {
      Alert.alert(tx("common_error", "Error"), err instanceof Error ? err.message : tx("restaurant_likeFailed", "Could not update like"));
    } finally {
      setLikeBusy(false);
    }
  }

  async function onCall() {
    const phone = String(restaurant?.phone || "").trim();
    if (!phone) return;
    try {
      await Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`);
    } catch {
      Alert.alert(tx("common_error", "Error"), tx("restaurant_openLinkFailed", "Could not open this link on your device."));
    }
  }

  async function onChat() {
    if (!restaurant) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (Number(user?.id) === Number(restaurant.ownerId)) {
      Alert.alert(tx("common_error", "Error"), tx("restaurant_cannotMessageSelf", "You cannot message your own business."));
      return;
    }
    setChatBusy(true);
    try {
      const res = await fetch(`${getApiBase()}/restaurants/${restaurant.id}/conversations`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not start chat");
      router.push(`/chat/${data.id}` as any);
    } catch (err) {
      Alert.alert(tx("common_error", "Error"), err instanceof Error ? err.message : tr("Could not start chat"));
    } finally {
      setChatBusy(false);
    }
  }

  const canReserve = !!(item?.acceptsReservations && restaurant?.acceptsReservations);
  const reserveFee = Number(restaurant?.reservationFee) || 0;
  const mealTotal = item ? item.price * qty : 0;
  const deliveryFee = reserveFulfillment === "delivery" ? Number((restaurant as { deliveryFee?: number } | null)?.deliveryFee) || 0 : 0;
  const reserveDue = reserveFulfillment === "delivery" || reservePayFull ? mealTotal + deliveryFee : reserveFee * qty;

  async function submitReserve() {
    if (!item || !restaurant) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (reserveFulfillment === "delivery" && !reserveAddress.trim()) {
      Alert.alert(tx("restaurant_deliveryAddress", "Delivery address"));
      return;
    }
    setReserveBusy(true);
    try {
      const created = await createRestaurantReservation(restaurant.id, {
        dailyMenuItemId: item.id,
        quantity: qty,
        fulfillment: reserveFulfillment,
        paymentMode: reserveFulfillment === "delivery" || reservePayFull ? "full" : "deposit",
        deliveryAddress: reserveFulfillment === "delivery" ? reserveAddress.trim() : undefined,
      }, { token });
      if (created.payment?.clientSecret) {
        const pay = await presentRestaurantPayment({
          clientSecret: created.payment.clientSecret,
          orderId: created.reservation.id,
          token,
          country: restaurant.country,
          merchantDisplayName: restaurant.name,
        });
        if (pay.status !== "completed") {
          Alert.alert(tx("restaurant_reserve", "Reserve"), "message" in pay ? pay.message : tx("restaurant_paymentFailed", "Payment failed. Please try again."));
          return;
        }
      }
      setReserveOpen(false);
      Alert.alert(tx("restaurant_reserve", "Reserve"), `#${created.reservation.id}`);
    } catch (err) {
      Alert.alert(tx("common_error", "Error"), err instanceof Error ? err.message : tx("restaurant_reserveFailed", "Could not reserve"));
    } finally {
      setReserveBusy(false);
    }
  }

  async function onComment() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    const body = commentBody.trim();
    if (body.length < 2 || !item) return;
    setCommentBusy(true);
    try {
      const comment = await postDishComment(restaurantId, {
        body,
        dailyMenuItemId: item.id,
        dishModelId: item.dishModelId ?? undefined,
      }, { token });
      setComments((prev) => [comment, ...prev]);
      setCommentBody("");
    } catch (err) {
      Alert.alert(tx("common_error", "Error"), err instanceof Error ? err.message : tx("restaurant_commentFailed", "Could not post comment"));
    } finally {
      setCommentBusy(false);
    }
  }

  if (loading) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator color={C.primary} />
      </View>
    );
  }

  if (error || !item || !restaurant) {
    return (
      <View style={[styles.screen, styles.center, { padding: 24 }]}>
        <Text style={styles.error}>{error || tx("restaurant_dishMissing", "This dish is unavailable")}</Text>
        <Pressable onPress={() => router.back()} style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>{tx("common_back", "Back")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.topBar, { paddingTop: Math.max(12, insets.top) }]}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={tx("common_back", "Back")}>
          <Ionicons name="chevron-back" size={24} color={C.text} />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>{item.name}</Text>
        <Pressable onPress={() => router.push("/restaurant/cart" as any)} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={tx("restaurant_viewCart", "View cart")}>
          <Ionicons name="cart-outline" size={24} color={C.text} />
          {cartQty > 0 ? <View style={styles.cartBadge}><Text style={styles.cartBadgeText}>{cartQty}</Text></View> : null}
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: cartQty > 0 ? 148 : 32 }} keyboardShouldPersistTaps="handled">
        <View testID="restaurant-dish-page" onLayout={(event) => setGalleryWidth(event.nativeEvent.layout.width)} style={styles.gallery}>
          {photos.length > 0 && galleryWidth > 0 ? (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(event) => setPhotoIndex(Math.min(photos.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / galleryWidth))))}
              testID="restaurant-dish-gallery"
            >
              {photos.map((photo, index) => (
                <Image key={photo} source={{ uri: photo }} contentFit="cover" style={{ width: galleryWidth, height: Math.round(galleryWidth * 9 / 16) }} accessibilityLabel={`${item.name} ${index + 1}/${photos.length}`} />
              ))}
            </ScrollView>
          ) : (
            <View style={styles.emptyPhoto}><Ionicons name="restaurant-outline" size={42} color={C.muted} /></View>
          )}
          {photos.length > 1 ? <View style={styles.counter}><Text style={styles.counterText}>{photoIndex + 1} / {photos.length}</Text></View> : null}
        </View>

        <Pressable onPress={() => router.push(`/restaurant/${restaurant.id}` as any)}>
          <Text style={styles.restaurant}>{restaurant.name}</Text>
        </Pressable>
        <Text style={styles.title}>{item.name}</Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{dishPrice(item.price, item.currency)}</Text>
          <Pressable
            onPress={() => void onLike()}
            disabled={likeBusy}
            style={[styles.likeBtn, liked && styles.likeBtnOn]}
            testID="restaurant-dish-like"
            accessibilityRole="button"
            accessibilityLabel={tx("restaurant_like", "Like")}
          >
            <Ionicons name={liked ? "heart" : "heart-outline"} size={16} color={liked ? C.white : C.primary} />
            <Text style={[styles.likeText, liked && styles.likeTextOn]}>{likeCount}</Text>
          </Pressable>
        </View>
        {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
        {item.ingredients ? <Text style={styles.meta}>{tx("restaurant_ingredients", "Ingredients")}: {item.ingredients}</Text> : null}
        {item.allergens ? <Text style={styles.meta}>{tx("restaurant_allergens", "Allergens")}: {item.allergens}</Text> : null}

        <View style={styles.contactRow}>
          {restaurant.phone ? (
            <Pressable onPress={() => void onCall()} style={styles.phonePill} accessibilityRole="button" accessibilityLabel={tx("restaurant_call", "Call")}>
              <Ionicons name="call" size={16} color={C.primary} />
              <Text style={styles.phoneText}>{displayPhone(restaurant.phone)}</Text>
            </Pressable>
          ) : <View style={{ flex: 1 }} />}
          <Pressable onPress={() => void onChat()} disabled={chatBusy} style={styles.chatBtn} accessibilityRole="button" accessibilityLabel={tr("Chat")}>
            {chatBusy ? <ActivityIndicator color={C.white} /> : (
              <>
                <Ionicons name="chatbubble-ellipses" size={16} color={C.white} />
                <Text style={styles.chatText}>{tr("Chat")}</Text>
              </>
            )}
          </Pressable>
        </View>

        <View style={styles.availRow}>
          <Ionicons name="time-outline" size={18} color={C.primary} />
          <Text style={styles.availText}>{availabilityText()}</Text>
        </View>

        <Text style={styles.qtyLabel}>{tx("restaurant_quantity", "Quantity")}</Text>
        <View style={styles.orderRow}>
          <View style={styles.stepper}>
            <Pressable onPress={() => setQty((n) => Math.max(1, n - 1))} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel="-">
              <Text style={styles.stepText}>−</Text>
            </Pressable>
            <Text style={styles.qtyValue}>{qty}</Text>
            <Pressable onPress={() => setQty((n) => Math.min(99, n + 1))} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel="+">
              <Text style={styles.stepText}>+</Text>
            </Pressable>
          </View>
          <Pressable
            disabled={!available || pending}
            onPress={() => void startOrder(false)}
            style={[styles.unavailableBtn, available && styles.addBtn]}
            testID="restaurant-dish-add"
          >
            <Text style={[styles.unavailableText, available && styles.addText]}>{available ? tx("restaurant_addToCart", "Add to cart") : tx("restaurant_unavailable", "Unavailable")}</Text>
          </Pressable>
          <Pressable
            disabled={!available || pending}
            onPress={() => void startOrder(true)}
            style={styles.buyBtn}
            testID="restaurant-dish-buy"
          >
            {pending ? <ActivityIndicator color={C.white} /> : <Text style={styles.buyText}>{tx("restaurant_buyNow", "Buy")}</Text>}
          </Pressable>
        </View>
        {canReserve ? (
          <Pressable
            testID="restaurant-dish-reserve"
            onPress={() => setReserveOpen(true)}
            style={styles.reserveBtn}
          >
            <Text style={styles.reserveText}>{tx("restaurant_reserve", "Reserve")}</Text>
          </Pressable>
        ) : null}

        <Text style={styles.sectionTitle}>{tx("restaurant_dishComments", "Client comments")}</Text>
        <View style={styles.commentBox}>
          <TextInput
            value={commentBody}
            onChangeText={setCommentBody}
            placeholder={tx("restaurant_commentPlaceholder", "Add a comment...")}
            placeholderTextColor={C.muted}
            style={styles.commentInput}
            editable={!commentBusy}
            onFocus={() => {
              if (!token) router.push("/auth/login" as any);
            }}
            testID="restaurant-dish-comment-input"
          />
          <Pressable onPress={() => void onComment()} disabled={commentBusy} style={styles.commentSend} testID="restaurant-dish-comment-send">
            <Text style={styles.commentSendText}>{tx("restaurant_postComment", "Post")}</Text>
          </Pressable>
        </View>
        {comments.length === 0 ? (
          <Text style={styles.meta}>{tx("restaurant_noDishComments", "No dish comments yet.")}</Text>
        ) : comments.map((comment) => (
          <View key={comment.id} style={styles.commentCard} testID={`restaurant-dish-comment-${comment.id}`}>
            {comment.customerAvatar ? (
              <Image source={{ uri: comment.customerAvatar }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}><Ionicons name="person" size={18} color="#98A2B3" /></View>
            )}
            <View style={{ flex: 1 }}>
              <View style={styles.commentHead}>
                <Text style={styles.commentAuthor}>{comment.customerName || tx("restaurant_customer", "Customer")}</Text>
                <Text style={styles.commentTime}>{relativeCommentTime(comment.createdAt, lang)}</Text>
              </View>
              <Text style={styles.commentBody}>{comment.body}</Text>
              {comment.ownerReply ? <Text style={styles.ownerReply}>{tx("restaurant_ownerReply", "Owner")}: {comment.ownerReply}</Text> : null}
            </View>
          </View>
        ))}
      </ScrollView>

      {cartQty > 0 ? (
        <Pressable style={[styles.cartBar, { marginBottom: Math.max(10, insets.bottom) }]} onPress={() => router.push("/restaurant/cart" as any)}>
          <Text style={styles.cartBarText}>{tx("restaurant_cart", "Cart")} · {cartQty} · {dishPrice(cartTotal, item.currency)}</Text>
          <View style={styles.cartBarIcon}><Ionicons name="cart-outline" size={20} color={C.white} /></View>
        </Pressable>
      ) : null}

      <Modal visible={reserveOpen} animationType="slide" transparent onRequestClose={() => setReserveOpen(false)}>
        <View style={styles.modalWrap}>
          <View style={[styles.modal, { paddingBottom: Math.max(18, insets.bottom) }]}>
            <Text style={styles.title}>{tx("restaurant_reserve", "Reserve")}</Text>
            <Text style={styles.meta}>{tx("restaurant_reserveFeeHint", "The restaurant sets the reservation fee. You can pay the full amount if you want.")}</Text>
            <View style={styles.orderRow}>
              <Pressable onPress={() => setReserveFulfillment("pickup")} style={[styles.reserveChoice, reserveFulfillment === "pickup" && styles.reserveChoiceOn]}>
                <Text style={[styles.reserveChoiceText, reserveFulfillment === "pickup" && styles.reserveChoiceTextOn]}>{tx("restaurant_pickup", "Pickup")}</Text>
              </Pressable>
              <Pressable onPress={() => { setReserveFulfillment("delivery"); setReservePayFull(true); }} style={[styles.reserveChoice, reserveFulfillment === "delivery" && styles.reserveChoiceOn]}>
                <Text style={[styles.reserveChoiceText, reserveFulfillment === "delivery" && styles.reserveChoiceTextOn]}>{tx("restaurant_delivery", "Delivery")}</Text>
              </Pressable>
            </View>
            {reserveFulfillment === "delivery" ? (
              <>
                <TextInput value={reserveAddress} onChangeText={setReserveAddress} placeholder={tx("restaurant_deliveryAddress", "Delivery address")} placeholderTextColor={C.muted} style={styles.commentInput} />
                <Text style={styles.meta}>{tx("restaurant_deliveryPaysFull", "Delivery reservations are paid in full.")}</Text>
              </>
            ) : (
              <Pressable onPress={() => setReservePayFull((v) => !v)} style={{ marginTop: 10 }}>
                <Text style={styles.meta}>{reservePayFull ? "☑" : "☐"} {tx("restaurant_payFullNow", "Pay the full amount now")}</Text>
              </Pressable>
            )}
            <Text style={[styles.price, { marginTop: 10 }]}>{dishPrice(reserveDue, item.currency)}</Text>
            <Pressable style={styles.primaryAction} disabled={reserveBusy} onPress={() => void submitReserve()}>
              {reserveBusy ? <ActivityIndicator color={C.white} /> : <Text style={styles.primaryActionText}>{reserveDue > 0 ? tx("restaurant_reserveAndPay", "Reserve and pay") : tx("restaurant_reserve", "Reserve")}</Text>}
            </Pressable>
            <Pressable onPress={() => setReserveOpen(false)} style={{ marginTop: 10 }}>
              <Text style={{ textAlign: "center", color: C.muted, fontWeight: "700" }}>{tx("common_close", "Close")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={customize} animationType="slide" transparent onRequestClose={() => setCustomize(false)}>
        <View style={styles.modalWrap}>
          <View style={[styles.modal, { paddingBottom: Math.max(18, insets.bottom) }]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.title}>{item.name}</Text>
              {item.category ? <Text style={styles.meta}>{localizeDishCategory(item.category, lang, item.name)}</Text> : null}
              {groups.map((group) => (
                <View key={group.id} style={{ marginTop: 10 }}>
                  <Text style={styles.sectionTitle}>{group.name}{group.required ? " *" : ""}</Text>
                  {group.options.map((option) => (
                    <Pressable key={option.id} disabled={option.soldOut} onPress={() => toggleOption(group, option.id)} style={styles.optRow}>
                      <Text style={{ flex: 1, opacity: option.soldOut ? 0.4 : 1, color: C.text }}>
                        {(selected[group.id] || []).includes(option.id) ? "☑ " : "☐ "}
                        {option.name}
                        {option.priceDelta ? ` (+${formatMoney(option.priceDelta, item.currency)})` : ""}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ))}
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder={tx("restaurant_orderNotesPlaceholder", "Special instructions")}
                placeholderTextColor={C.muted}
                style={styles.commentInput}
              />
              <Pressable style={styles.primaryAction} onPress={() => void confirmCustomize()}>
                <Text style={styles.primaryActionText}>{buyAfterAdd ? tx("restaurant_buyNow", "Buy") : tx("restaurant_addToCart", "Add to cart")}</Text>
              </Pressable>
              <Pressable onPress={() => setCustomize(false)} style={{ marginTop: 10 }}>
                <Text style={{ textAlign: "center", color: C.muted, fontWeight: "700" }}>{tx("common_close", "Close")}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  center: { alignItems: "center", justifyContent: "center" },
  topBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 8, backgroundColor: C.white },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  topTitle: { flex: 1, textAlign: "center", fontWeight: "800", color: C.text, fontSize: 17 },
  cartBadge: { position: "absolute", top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  cartBadgeText: { color: C.white, fontSize: 10, fontWeight: "800" },
  gallery: { borderRadius: 18, overflow: "hidden", backgroundColor: "#F5F7F6" },
  emptyPhoto: { height: 180, alignItems: "center", justifyContent: "center" },
  counter: { position: "absolute", right: 10, bottom: 10, backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 15 },
  counterText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  restaurant: { marginTop: 14, color: C.primary, fontWeight: "800", fontSize: 16 },
  title: { marginTop: 2, fontSize: 28, fontWeight: "900", color: C.text },
  priceRow: { marginTop: 4, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  price: { color: C.primary, fontSize: 22, fontWeight: "900" },
  description: { fontSize: 15, lineHeight: 22, color: "#344054", marginTop: 8, marginBottom: 12 },
  meta: { color: C.muted, fontSize: 13, lineHeight: 20 },
  contactRow: { marginTop: 8, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 8, flexDirection: "row", alignItems: "center", gap: 8 },
  phonePill: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 6 },
  phoneText: { color: C.text, fontWeight: "700", fontSize: 14 },
  chatBtn: { backgroundColor: C.primary, borderRadius: 999, minHeight: 40, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 6 },
  chatText: { color: C.white, fontWeight: "800" },
  availRow: { marginTop: 12, borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  availText: { color: C.text, fontWeight: "600", flex: 1, fontSize: 13, lineHeight: 18 },
  qtyLabel: { marginTop: 12, color: C.muted, fontWeight: "700" },
  orderRow: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 8 },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: C.border, borderRadius: 12, minHeight: 48, paddingHorizontal: 4 },
  stepBtn: { width: 32, height: 40, alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 22, color: C.text, fontWeight: "600" },
  qtyValue: { minWidth: 22, textAlign: "center", fontWeight: "800", color: C.text, fontSize: 16 },
  unavailableBtn: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1.5, borderColor: "#D92D20", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  unavailableText: { color: "#D92D20", fontWeight: "800", fontSize: 13 },
  addBtn: { borderColor: C.primary },
  addText: { color: C.primary },
  buyBtn: { flex: 1, minHeight: 48, borderRadius: 12, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },
  buyText: { color: C.white, fontWeight: "800", fontSize: 16 },
  reserveBtn: { marginTop: 8, minHeight: 48, borderRadius: 12, borderWidth: 1.5, borderColor: C.primary, alignItems: "center", justifyContent: "center" },
  reserveText: { color: C.primary, fontWeight: "800", fontSize: 16 },
  reserveChoice: { flex: 1, minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" },
  reserveChoiceOn: { backgroundColor: C.primary, borderColor: C.primary },
  reserveChoiceText: { fontWeight: "800", color: C.text },
  reserveChoiceTextOn: { color: C.white },
  likeBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: C.primary, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  likeBtnOn: { backgroundColor: C.primary },
  likeText: { color: C.primary, fontWeight: "800" },
  likeTextOn: { color: C.white },
  primaryAction: { backgroundColor: C.primary, minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 12 },
  primaryActionText: { color: C.white, fontWeight: "800", fontSize: 16 },
  sectionTitle: { marginTop: 14, marginBottom: 10, fontSize: 18, fontWeight: "800", color: C.text },
  commentBox: { flexDirection: "row", gap: 8, alignItems: "center", marginBottom: 12 },
  commentInput: { flex: 1, minHeight: 46, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, color: C.text, backgroundColor: C.white },
  commentSend: { backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 16, minHeight: 46, alignItems: "center", justifyContent: "center" },
  commentSendText: { color: C.white, fontWeight: "800" },
  commentCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12, marginBottom: 8, flexDirection: "row", gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#F2F4F7" },
  avatarFallback: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#F2F4F7", alignItems: "center", justifyContent: "center" },
  commentHead: { flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" },
  commentAuthor: { fontWeight: "800", color: C.text, flex: 1 },
  commentTime: { color: C.muted, fontSize: 12 },
  commentBody: { color: C.text, lineHeight: 20, marginTop: 2 },
  ownerReply: { marginTop: 6, color: C.muted, fontWeight: "600" },
  cartBar: { position: "absolute", left: 16, right: 16, bottom: 0, backgroundColor: C.primary, borderRadius: 16, paddingHorizontal: 16, minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cartBarText: { color: C.white, fontWeight: "800", fontSize: 16 },
  cartBarIcon: { borderLeftWidth: 1, borderLeftColor: "rgba(255,255,255,0.35)", paddingLeft: 12 },
  error: { color: C.text, fontWeight: "700", textAlign: "center", marginBottom: 12 },
  secondaryBtn: { borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  secondaryText: { color: C.text, fontWeight: "700" },
  modalWrap: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" },
  modal: { backgroundColor: C.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: "86%" },
  optRow: { paddingVertical: 8 },
});
