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
import { formatDishAvailabilityLine } from "@/lib/restaurantAvailability";
import { localizeDishCategory } from "@/lib/restaurantCountryCuisines";
import { C } from "@/lib/restaurantTheme";

export default function RestaurantDishScreen() {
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
        quantity: 1,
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
          <Ionicons name="cart-outline" size={22} color={C.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 140 }} keyboardShouldPersistTaps="handled">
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
                <Image key={photo} source={{ uri: photo }} contentFit="cover" style={{ width: galleryWidth, height: Math.min(galleryWidth, 280) }} accessibilityLabel={`${item.name} ${index + 1}/${photos.length}`} />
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
        <Text style={styles.price}>{formatMoney(item.price, item.currency)}</Text>
        {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
        {item.category ? <Text style={styles.meta}>{localizeDishCategory(item.category, lang, item.name)}</Text> : null}
        {item.ingredients ? <Text style={styles.meta}>{tx("restaurant_ingredients", "Ingredients")}: {item.ingredients}</Text> : null}
        {item.allergens ? <Text style={styles.meta}>{tx("restaurant_allergens", "Allergens")}: {item.allergens}</Text> : null}
        <Text style={styles.meta}>{formatDishAvailabilityLine(item, lang)}</Text>

        <View style={styles.likeRow}>
          <Pressable
            onPress={() => void onLike()}
            disabled={likeBusy}
            style={[styles.likeBtn, liked && styles.likeBtnOn]}
            testID="restaurant-dish-like"
            accessibilityRole="button"
            accessibilityLabel={tx("restaurant_like", "Like")}
          >
            <Ionicons name={liked ? "heart" : "heart-outline"} size={20} color={liked ? C.white : C.primary} />
            <Text style={[styles.likeText, liked && styles.likeTextOn]}>{likeCount}</Text>
          </Pressable>
        </View>

        <View style={styles.actions}>
          <Pressable
            disabled={!available || pending}
            onPress={() => void startOrder(false)}
            style={[styles.secondaryAction, (!available || pending) && { opacity: 0.55 }]}
            testID="restaurant-dish-add"
          >
            <Text style={styles.secondaryActionText}>{available ? tx("restaurant_addToCart", "Add to cart") : tx("common_unavailable", "Unavailable")}</Text>
          </Pressable>
          <Pressable
            disabled={!available || pending}
            onPress={() => void startOrder(true)}
            style={[styles.primaryAction, (!available || pending) && { opacity: 0.55 }]}
            testID="restaurant-dish-buy"
          >
            {pending ? <ActivityIndicator color={C.white} /> : <Text style={styles.primaryActionText}>{tx("restaurant_buyNow", "Buy")}</Text>}
          </Pressable>
        </View>

        <Text style={styles.sectionTitle}>{tx("restaurant_dishComments", "Customer comments")}</Text>
        <View style={styles.commentBox}>
          <TextInput
            value={commentBody}
            onChangeText={setCommentBody}
            placeholder={token ? tx("restaurant_commentPlaceholder", "Write a comment") : tx("restaurant_signInToComment", "Sign in to comment")}
            placeholderTextColor={C.muted}
            style={styles.commentInput}
            editable={!commentBusy}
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
            <Text style={styles.commentAuthor}>{comment.customerName || tx("restaurant_customer", "Customer")}</Text>
            <Text style={styles.commentBody}>{comment.body}</Text>
            {comment.ownerReply ? <Text style={styles.ownerReply}>{tx("restaurant_ownerReply", "Owner")}: {comment.ownerReply}</Text> : null}
          </View>
        ))}
      </ScrollView>

      {cartQty > 0 ? (
        <Pressable style={[styles.cartBar, { paddingBottom: Math.max(12, insets.bottom) }]} onPress={() => router.push("/restaurant/cart" as any)}>
          <Text style={styles.cartBarText}>{tx("restaurant_viewCart", "View my basket")} · {cartQty} · {formatMoney(cartTotal, item.currency)}</Text>
        </Pressable>
      ) : null}

      <Modal visible={customize} animationType="slide" transparent onRequestClose={() => setCustomize(false)}>
        <View style={styles.modalWrap}>
          <View style={[styles.modal, { paddingBottom: Math.max(18, insets.bottom) }]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.title}>{item.name}</Text>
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
  screen: { flex: 1, backgroundColor: C.background },
  center: { alignItems: "center", justifyContent: "center" },
  topBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  topTitle: { flex: 1, textAlign: "center", fontWeight: "800", color: C.text, fontSize: 16 },
  gallery: { borderRadius: 16, overflow: "hidden", backgroundColor: "#F5F7F6" },
  emptyPhoto: { height: 180, alignItems: "center", justifyContent: "center" },
  counter: { position: "absolute", right: 10, bottom: 10, backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 15 },
  counterText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  restaurant: { marginTop: 14, color: C.muted, fontWeight: "700" },
  title: { marginTop: 4, fontSize: 24, fontWeight: "900", color: C.text },
  price: { color: C.primary, fontSize: 22, fontWeight: "900", marginTop: 6 },
  description: { fontSize: 16, lineHeight: 24, color: C.text, marginVertical: 12 },
  meta: { color: C.muted, fontSize: 14, lineHeight: 22 },
  likeRow: { marginTop: 14, flexDirection: "row" },
  likeBtn: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: C.primary, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  likeBtnOn: { backgroundColor: C.primary },
  likeText: { color: C.primary, fontWeight: "800" },
  likeTextOn: { color: C.white },
  actions: { flexDirection: "row", gap: 10, marginTop: 16 },
  primaryAction: { flex: 1, backgroundColor: C.primary, minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  primaryActionText: { color: C.white, fontWeight: "800", fontSize: 16 },
  secondaryAction: { flex: 1, borderWidth: 1.5, borderColor: C.primary, minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  secondaryActionText: { color: C.primary, fontWeight: "800", fontSize: 16 },
  sectionTitle: { marginTop: 22, marginBottom: 10, fontSize: 18, fontWeight: "800", color: C.text },
  commentBox: { flexDirection: "row", gap: 8, alignItems: "center", marginBottom: 12 },
  commentInput: { flex: 1, minHeight: 46, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, color: C.text },
  commentSend: { backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 14, minHeight: 46, alignItems: "center", justifyContent: "center" },
  commentSendText: { color: C.white, fontWeight: "800" },
  commentCard: { backgroundColor: "#F5F7F6", borderRadius: 12, padding: 12, marginBottom: 8 },
  commentAuthor: { fontWeight: "800", color: C.text, marginBottom: 4 },
  commentBody: { color: C.text, lineHeight: 20 },
  ownerReply: { marginTop: 6, color: C.muted, fontWeight: "600" },
  cartBar: { position: "absolute", left: 16, right: 16, bottom: 12, backgroundColor: C.primary, borderRadius: 16, padding: 14 },
  cartBarText: { color: C.white, fontWeight: "800", textAlign: "center" },
  error: { color: C.text, fontWeight: "700", textAlign: "center", marginBottom: 12 },
  secondaryBtn: { borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  secondaryText: { color: C.text, fontWeight: "700" },
  modalWrap: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" },
  modal: { backgroundColor: C.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: "86%" },
  optRow: { paddingVertical: 8 },
});
