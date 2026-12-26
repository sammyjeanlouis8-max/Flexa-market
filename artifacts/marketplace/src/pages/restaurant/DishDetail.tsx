import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Clock, Heart, MessageCircle, Phone, ShoppingCart, UtensilsCrossed, User } from "lucide-react";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
  fetchDishComments,
  fetchDishOptions,
  fetchDishPage,
  fetchRestaurant,
  formatMoney,
  createRestaurantReservation,
  postDishComment,
  toggleDishLike,
  type DailyMenuItem,
  type DishComment,
  type DishOptionGroup,
  type Restaurant,
} from "@/lib/restaurantApi";
import { cartConflictsWithRestaurant, cartTotals, clearRestaurantCart, getRestaurantCart, upsertCartLine } from "@/lib/restaurantCart";
import { formatAvailableDays } from "@/lib/restaurantAvailability";
import { localizeDishCategory } from "@/lib/restaurantCountryCuisines";
import { useAuth } from "@/contexts/auth";
import { RestaurantStripePay } from "@/components/restaurant/RestaurantStripePay";
import { fetchStripeConfig } from "@/lib/stripeBrowser";

export default function DishDetail() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || "fr").slice(0, 2);
  const { user } = useAuth();
  const [, params] = useRoute("/restaurant/:restaurantId/dish/:dishId");
  const [, setLocation] = useLocation();
  const restaurantId = Number(params?.restaurantId);
  const dishId = Number(params?.dishId);

  const [item, setItem] = useState<DailyMenuItem | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [comments, setComments] = useState<DishComment[]>([]);
  const [likeCount, setLikeCount] = useState(0);
  const [liked, setLiked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [customize, setCustomize] = useState(false);
  const [buyAfterAdd, setBuyAfterAdd] = useState(false);
  const [groups, setGroups] = useState<DishOptionGroup[]>([]);
  const [selected, setSelected] = useState<Record<number, number[]>>({});
  const [notes, setNotes] = useState("");
  const [cartCount, setCartCount] = useState(0);
  const [cartTotal, setCartTotal] = useState(0);
  const [qty, setQty] = useState(1);
  const [chatBusy, setChatBusy] = useState(false);
  const [reserveOpen, setReserveOpen] = useState(false);
  const [reserveFulfillment, setReserveFulfillment] = useState<"pickup" | "delivery">("pickup");
  const [reservePayFull, setReservePayFull] = useState(false);
  const [reserveAddress, setReserveAddress] = useState("");
  const [reserveSecret, setReserveSecret] = useState<string | null>(null);
  const [reserveKey, setReserveKey] = useState<string | null>(null);

  useEffect(() => {
    if (!Number.isFinite(restaurantId) || !Number.isFinite(dishId)) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([fetchDishPage(restaurantId, dishId), fetchRestaurant(restaurantId)])
      .then(async ([page, venue]) => {
        if (cancelled) return;
        setItem(page.item);
        setLikeCount(page.likeCount);
        setLiked(page.liked);
        setRestaurant(venue);
        setComments(await fetchDishComments(restaurantId, {
          dailyMenuItemId: page.item.id,
          dishModelId: page.item.dishModelId,
        }));
        const cart = getRestaurantCart();
        const sameCart = cart && cart.restaurantId === restaurantId ? cart : null;
        setCartCount(sameCart ? cartTotals(sameCart, 0).itemCount : 0);
        setCartTotal(sameCart ? cartTotals(sameCart, 0).total : 0);
        setError(null);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [restaurantId, dishId]);

  const photos = useMemo(() => Array.from(new Set((item?.photos || []).filter(Boolean))), [item]);
  const isOpen = !!(restaurant && !restaurant.temporarilyClosed && (restaurant.openNow || restaurant.isOpenNow));
  const published = String(restaurant?.status || "").toLowerCase() === "published";
  const available = !!(item?.orderableNow && !item.soldOut && isOpen && published);

  function addLine(
    extras?: { optionIds?: number[]; optionLabels?: string[]; priceDelta?: number; notes?: string },
    goCheckout = false,
  ) {
    if (!item || !restaurant) return;
    if (!available) {
      setMessage(t("restaurant.notOrderableNow", { defaultValue: "This meal is not available right now." }));
      return;
    }
    if (cartConflictsWithRestaurant(restaurant.id)) {
      const replace = window.confirm(
        `${t("restaurant.replaceCartTitle", { defaultValue: "Replace cart?" })}\n${t("restaurant.replaceCartBody", { defaultValue: "Your cart has items from another restaurant. Replace it?" })}`,
      );
      if (!replace) return;
      clearRestaurantCart();
    }
    const next = upsertCartLine(
      { id: restaurant.id, name: restaurant.name },
      {
        dailyMenuItemId: item.id,
        name: item.name,
        price: item.price + (extras?.priceDelta || 0),
        currency: item.currency,
        quantity: Math.max(1, Math.min(99, qty)),
        photo: item.photos?.[0] || null,
        availableFrom: item.availableFrom,
        availableUntil: item.availableUntil,
        optionIds: extras?.optionIds,
        optionLabels: extras?.optionLabels,
        notes: extras?.notes,
        mode: "order",
      },
    );
    setCartCount(cartTotals(next, 0).itemCount);
    setCartTotal(cartTotals(next, 0).total);
    setCustomize(false);
    setMessage(t("restaurant.addedCart", { defaultValue: "Added to cart." }));
    if (goCheckout) setLocation("/restaurant/checkout");
  }

  async function startOrder(goCheckout: boolean) {
    if (!item || !restaurant) return;
    if (!available) {
      setMessage(t("restaurant.notOrderableNow", { defaultValue: "This meal is not available right now." }));
      return;
    }
    setBuyAfterAdd(goCheckout);
    if (!item.dishModelId) {
      addLine(undefined, goCheckout);
      return;
    }
    setBusy(true);
    try {
      const nextGroups = (await fetchDishOptions(restaurant.id, item.dishModelId)).filter((group) => group.options.length > 0);
      if (!nextGroups.length) {
        addLine(undefined, goCheckout);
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
      setMessage(t("restaurant.optionsFailed"));
    } finally {
      setBusy(false);
    }
  }

  function confirmCustomize() {
    for (const group of groups) {
      const picked = selected[group.id] || [];
      if (picked.length < Math.max(group.required ? 1 : 0, group.minSelect)) {
        setMessage(t("restaurant.requiredChoice"));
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
    addLine({ optionIds, optionLabels, priceDelta, notes: notes.trim() || undefined }, buyAfterAdd);
  }

  async function onLike() {
    if (!user) {
      setLocation(`/auth/login?next=${encodeURIComponent(`/restaurant/${restaurantId}/dish/${dishId}`)}`);
      return;
    }
    try {
      const next = await toggleDishLike(restaurantId, dishId);
      setLiked(next.liked);
      setLikeCount(next.likeCount);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("restaurant.likeFailed", { defaultValue: "Could not update like" }));
    }
  }

  function dishPrice(amount: number, currency: string) {
    if (String(currency || "").toUpperCase() === "HTG") return `HTG ${Number(amount).toFixed(2)}`;
    return formatMoney(amount, currency);
  }

  function displayPhone(phone: string) {
    const digits = phone.replace(/\D/g, "");
    if (digits.length === 8) return `+509 ${digits.slice(0, 2)} ${digits.slice(2, 4)} ${digits.slice(4, 6)} ${digits.slice(6)}`;
    if (digits.length === 11 && digits.startsWith("509")) {
      return `+509 ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)} ${digits.slice(9)}`;
    }
    return phone;
  }

  function availabilityText() {
    if (!item) return "";
    const window = [clockLabel(item.availableFrom), clockLabel(item.availableUntil)].filter(Boolean).join(" – ");
    if (available && window) return `${t("restaurant.availableNow", { defaultValue: "Available now" })} : ${window}`;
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

  function clockLabel(value?: string | null) {
    const raw = String(value || "").trim();
    const match = raw.match(/^(\d{1,2}):(\d{2})/);
    if (!match) return raw;
    const hour = Number(match[1]);
    const suffix = hour >= 12 ? "PM" : "AM";
    return `${((hour + 11) % 12) + 1}:${match[2]} ${suffix}`;
  }

  function relativeCommentTime(iso: string) {
    const then = new Date(iso).getTime();
    if (!Number.isFinite(then)) return "";
    const minutes = Math.max(1, Math.round((Date.now() - then) / 60000));
    if (minutes < 60) return lang === "ht" ? `${minutes} min de sa` : lang === "fr" ? `il y a ${minutes} min` : `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return lang === "ht" ? `${hours} èdtan de sa` : lang === "fr" ? `il y a ${hours} h` : `${hours} h ago`;
    const days = Math.round(hours / 24);
    return lang === "ht" ? `${days} jou de sa` : lang === "fr" ? `il y a ${days} jour${days > 1 ? "s" : ""}` : `${days} day${days > 1 ? "s" : ""} ago`;
  }

  async function onChat() {
    if (!restaurant) return;
    if (!user) {
      setLocation(`/auth/login?next=${encodeURIComponent(`/restaurant/${restaurantId}/dish/${dishId}`)}`);
      return;
    }
    setChatBusy(true);
    try {
      const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
      const res = await fetch(`/api/restaurants/${restaurant.id}/conversations`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not start chat");
      setLocation(`/messages/${data.id}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not start chat");
    } finally {
      setChatBusy(false);
    }
  }

  const canReserve = !!(item?.acceptsReservations && restaurant?.acceptsReservations);
  const reserveFee = Number(restaurant?.reservationFee) || 0;
  const mealTotal = item ? item.price * qty : 0;
  const deliveryFee = reserveFulfillment === "delivery" ? Number(restaurant?.deliveryFee) || 0 : 0;
  const reserveDue = reserveFulfillment === "delivery" || reservePayFull ? mealTotal + deliveryFee : reserveFee * qty;

  async function submitReserve() {
    if (!item || !restaurant) return;
    if (!user) {
      setLocation(`/auth/login?next=${encodeURIComponent(`/restaurant/${restaurantId}/dish/${dishId}`)}`);
      return;
    }
    if (reserveFulfillment === "delivery" && !reserveAddress.trim()) {
      setMessage(t("restaurant.deliveryAddressRequired", { defaultValue: "Enter a delivery address." }));
      return;
    }
    setBusy(true);
    try {
      const reservation = await createRestaurantReservation(restaurant.id, {
        dailyMenuItemId: item.id,
        quantity: qty,
        fulfillment: reserveFulfillment,
        paymentMode: reserveFulfillment === "delivery" || reservePayFull ? "full" : "deposit",
        deliveryAddress: reserveFulfillment === "delivery" ? reserveAddress.trim() : undefined,
      });
      if (reservation.payment?.clientSecret) {
        const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
        const cfg = await fetchStripeConfig({ country: restaurant.country, token });
        setReserveKey(cfg.publishableKey);
        setReserveSecret(reservation.payment.clientSecret);
        return;
      }
      setReserveOpen(false);
      setMessage(`${t("restaurant.reserve", { defaultValue: "Reserve" })} #${reservation.id}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("restaurant.reserveFailed", { defaultValue: "Could not reserve" }));
    } finally {
      setBusy(false);
    }
  }

  async function onComment() {
    if (!user) {
      setLocation(`/auth/login?next=${encodeURIComponent(`/restaurant/${restaurantId}/dish/${dishId}`)}`);
      return;
    }
    const body = commentBody.trim();
    if (body.length < 2 || !item) return;
    setBusy(true);
    try {
      const comment = await postDishComment(restaurantId, {
        body,
        dailyMenuItemId: item.id,
        dishModelId: item.dishModelId,
      });
      setComments((prev) => [comment, ...prev]);
      setCommentBody("");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("restaurant.commentFailed", { defaultValue: "Could not post comment" }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <RestaurantPageGate>
      <RestaurantShell detail>
        <div className={`mx-auto min-h-dvh max-w-lg bg-white px-4 pt-2 ${cartCount > 0 ? "pb-40" : "pb-10"}`} data-testid="restaurant-dish-page">
          <div className="mb-3 flex items-center gap-2">
            <button type="button" onClick={() => setLocation(restaurantId ? `/restaurant/${restaurantId}` : "/restaurant")} className="inline-flex h-10 w-10 items-center justify-center" aria-label={t("common.back", { defaultValue: "Back" })}>
              <ArrowLeft className="h-5 w-5" />
            </button>
            <p className="min-w-0 flex-1 truncate text-center text-[17px] font-extrabold">{item?.name || ""}</p>
            <button type="button" onClick={() => setLocation("/restaurant/cart")} className="relative inline-flex h-10 w-10 items-center justify-center" aria-label={t("restaurant.viewCart", { defaultValue: "View cart" })}>
              <ShoppingCart className="h-5 w-5" />
              {cartCount > 0 ? <span className="absolute right-0.5 top-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#008A36] px-1 text-[10px] font-extrabold text-white">{cartCount}</span> : null}
            </button>
          </div>
          {loading ? <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p> : null}
          {error ? <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p> : null}
          {item && restaurant ? (
            <>
              <div className="relative overflow-hidden rounded-[18px] bg-neutral-100">
                {photos.length ? (
                  <img src={photos[photoIndex]} alt={item.name} className="aspect-[16/9] w-full object-cover" data-testid="restaurant-dish-gallery" />
                ) : (
                  <div className="flex aspect-[16/10] items-center justify-center"><UtensilsCrossed className="h-10 w-10 text-muted-foreground" /></div>
                )}
                {photos.length > 1 ? (
                  <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
                    {photos.map((photo, index) => (
                      <button key={photo} type="button" aria-label={`${item.name} ${index + 1}`} onClick={() => setPhotoIndex(index)} className={`h-2.5 w-2.5 rounded-full ${index === photoIndex ? "bg-white" : "bg-white/50"}`} />
                    ))}
                  </div>
                ) : null}
              </div>
              <Link href={`/restaurant/${restaurant.id}`} className="mt-3 block text-[16px] font-extrabold text-[#008A36]">{restaurant.name}</Link>
              <h1 className="mt-0.5 text-[28px] font-black leading-tight text-[#111827]">{item.name}</h1>
              <div className="mt-1 flex items-center justify-between gap-3">
                <p className="text-[22px] font-black text-[#008A36]">{dishPrice(item.price, item.currency)}</p>
                <button type="button" onClick={() => void onLike()} data-testid="restaurant-dish-like" className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-extrabold ${liked ? "border-[#008A36] bg-[#008A36] text-white" : "border-[#008A36] text-[#008A36]"}`}>
                  <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} />
                  {likeCount}
                </button>
              </div>
              {item.description ? <p className="mt-2 whitespace-pre-wrap text-[15px] leading-[22px] text-[#344054]">{item.description}</p> : null}
              {item.ingredients ? <p className="mt-2 text-sm text-muted-foreground">{t("restaurant.ingredients", { defaultValue: "Ingredients" })}: {item.ingredients}</p> : null}
              {item.allergens ? <p className="text-sm text-muted-foreground">{t("restaurant.allergens")}: {item.allergens}</p> : null}

              <div className="mt-3 flex items-center gap-2 rounded-2xl border border-[#E4E7EC] px-3 py-2">
                {restaurant.phone ? (
                  <a href={`tel:${restaurant.phone}`} className="inline-flex min-w-0 flex-1 items-center gap-2 text-sm font-bold text-[#111827]">
                    <Phone className="h-4 w-4 text-[#008A36]" />
                    <span className="truncate">{displayPhone(restaurant.phone)}</span>
                  </a>
                ) : <span className="flex-1" />}
                <button type="button" onClick={() => void onChat()} disabled={chatBusy} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#008A36] px-3.5 text-sm font-extrabold text-white">
                  <MessageCircle className="h-4 w-4" />
                  Chat
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2 rounded-[14px] border border-[#E4E7EC] px-3 py-2.5 text-[13px] font-semibold text-[#111827]">
                <Clock className="h-4 w-4 shrink-0 text-[#008A36]" />
                <span className="min-w-0 leading-5">{availabilityText()}</span>
              </div>

              <p className="mt-3 text-sm font-bold text-[#667085]">{t("restaurant.quantity", { defaultValue: "Quantity" })}</p>
              <div className="mt-2 flex items-center gap-2">
                <div className="inline-flex min-h-12 items-center rounded-xl border border-[#E4E7EC] px-1">
                  <button type="button" className="h-10 w-8 text-xl text-[#111827]" onClick={() => setQty((n) => Math.max(1, n - 1))} aria-label="-">−</button>
                  <span className="min-w-6 text-center text-base font-extrabold">{qty}</span>
                  <button type="button" className="h-10 w-8 text-xl text-[#111827]" onClick={() => setQty((n) => Math.min(99, n + 1))} aria-label="+">+</button>
                </div>
                <button type="button" disabled={!available || busy} onClick={() => void startOrder(false)} data-testid="restaurant-dish-add" className={`min-h-12 flex-1 rounded-xl border-[1.5px] bg-white px-2 text-sm font-extrabold ${available ? "border-[#008A36] text-[#008A36]" : "border-[#D92D20] text-[#D92D20]"}`}>
                  {available ? t("restaurant.addToCart") : t("restaurant.unavailable", { defaultValue: "Unavailable" })}
                </button>
                <button type="button" disabled={!available || busy} onClick={() => void startOrder(true)} data-testid="restaurant-dish-buy" className="min-h-12 flex-1 rounded-xl bg-[#008A36] text-base font-extrabold text-white">
                  {t("restaurant.buyNow", { defaultValue: "Buy" })}
                </button>
              </div>
              {canReserve ? (
                <button type="button" data-testid="restaurant-dish-reserve" onClick={() => { setReserveOpen(true); setReserveSecret(null); }} className="mt-2 min-h-12 w-full rounded-xl border-[1.5px] border-[#008A36] text-sm font-extrabold text-[#008A36]">
                  {t("restaurant.reserve", { defaultValue: "Reserve" })}
                </button>
              ) : null}

              {message ? <p className="mt-3 text-sm font-semibold text-[#008A36]">{message}</p> : null}

              <h2 className="mt-4 text-lg font-extrabold text-[#111827]">{t("restaurant.dishComments", { defaultValue: "Client comments" })}</h2>
              <div className="mt-3 flex gap-2">
                <input
                  value={commentBody}
                  onChange={(event) => setCommentBody(event.target.value)}
                  placeholder={t("restaurant.commentPlaceholder", { defaultValue: "Add a comment..." })}
                  onFocus={() => {
                    if (!user) setLocation(`/auth/login?next=${encodeURIComponent(`/restaurant/${restaurantId}/dish/${dishId}`)}`);
                  }}
                  className="min-h-[46px] flex-1 rounded-xl border border-[#E4E7EC] px-3 text-sm"
                  data-testid="restaurant-dish-comment-input"
                />
                <button type="button" onClick={() => void onComment()} disabled={busy} data-testid="restaurant-dish-comment-send" className="rounded-xl bg-[#008A36] px-4 font-extrabold text-white">
                  {t("restaurant.postComment", { defaultValue: "Post" })}
                </button>
              </div>
              <div className="mt-4 space-y-3">
                {comments.length === 0 ? <p className="text-sm text-muted-foreground">{t("restaurant.noDishComments", { defaultValue: "No comments yet." })}</p> : null}
                {comments.map((comment) => (
                  <article key={comment.id} className="flex gap-3 rounded-[14px] border border-[#E4E7EC] bg-white p-3" data-testid={`restaurant-dish-comment-${comment.id}`}>
                    {comment.customerAvatar ? <img src={comment.customerAvatar} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F2F4F7]"><User className="h-5 w-5 text-neutral-400" /></span>}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-extrabold">{comment.customerName || t("restaurant.customer", { defaultValue: "Customer" })}</p>
                        <p className="shrink-0 text-xs text-[#667085]">{relativeCommentTime(comment.createdAt)}</p>
                      </div>
                      <p className="mt-1 text-sm leading-5">{comment.body}</p>
                      {comment.ownerReply ? <p className="mt-2 text-sm text-muted-foreground">{t("restaurant.ownerReply", { defaultValue: "Owner" })}: {comment.ownerReply}</p> : null}
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : null}
        </div>

        {cartCount > 0 ? (
          <div className="fixed inset-x-0 bottom-3 z-40 px-4">
            <button type="button" onClick={() => setLocation("/restaurant/cart")} className="mx-auto flex min-h-[54px] w-full max-w-lg items-center justify-between rounded-2xl bg-[#008A36] px-4 font-extrabold text-white">
              <span>{t("restaurant.cartTitle", { defaultValue: "Cart" })} · {cartCount} · {item ? dishPrice(cartTotal, item.currency) : ""}</span>
              <span className="border-l border-white/35 pl-3"><ShoppingCart className="h-5 w-5" /></span>
            </button>
          </div>
        ) : null}

        {reserveOpen && item && restaurant ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center">
            <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl">
              <p className="font-extrabold">{t("restaurant.reserve", { defaultValue: "Reserve" })} · {item.name}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("restaurant.reserveFeeHint", { defaultValue: "The restaurant sets the reservation fee. You can pay the full amount if you want." })}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => setReserveFulfillment("pickup")} className={`min-h-10 flex-1 rounded-xl border text-sm font-bold ${reserveFulfillment === "pickup" ? "border-[#008A36] bg-[#008A36] text-white" : ""}`}>{t("restaurant.pickup", { defaultValue: "Pickup" })}</button>
                <button type="button" onClick={() => { setReserveFulfillment("delivery"); setReservePayFull(true); }} className={`min-h-10 flex-1 rounded-xl border text-sm font-bold ${reserveFulfillment === "delivery" ? "border-[#008A36] bg-[#008A36] text-white" : ""}`}>{t("restaurant.delivery", { defaultValue: "Delivery" })}</button>
              </div>
              {reserveFulfillment === "delivery" ? (
                <input value={reserveAddress} onChange={(e) => setReserveAddress(e.target.value)} placeholder={t("restaurant.deliveryAddress", { defaultValue: "Delivery address" })} className="mt-3 min-h-11 w-full rounded-xl border px-3 text-sm" />
              ) : (
                <label className="mt-3 flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={reservePayFull} onChange={(e) => setReservePayFull(e.target.checked)} />
                  {t("restaurant.payFullNow", { defaultValue: "Pay the full amount now" })}
                </label>
              )}
              {reserveFulfillment === "delivery" ? <p className="mt-2 text-sm font-semibold text-[#008A36]">{t("restaurant.deliveryPaysFull", { defaultValue: "Delivery reservations are paid in full." })}</p> : null}
              <p className="mt-3 text-sm font-extrabold">{t("restaurant.amountDue", { defaultValue: "Amount due" })}: {dishPrice(reserveDue, item.currency)}</p>
              {reserveSecret && reserveKey ? (
                <div className="mt-3">
                  <RestaurantStripePay clientSecret={reserveSecret} publishableKey={reserveKey} onPaid={() => { setReserveOpen(false); setReserveSecret(null); setMessage(t("restaurant.paymentReceived", { defaultValue: "Payment received" })); }} />
                </div>
              ) : (
                <button type="button" disabled={busy} onClick={() => void submitReserve()} className="mt-3 min-h-12 w-full rounded-xl bg-[#008A36] font-extrabold text-white">
                  {reserveDue > 0 ? t("restaurant.reserveAndPay", { defaultValue: "Reserve and pay" }) : t("restaurant.reserve", { defaultValue: "Reserve" })}
                </button>
              )}
              <button type="button" onClick={() => setReserveOpen(false)} className="mt-2 w-full text-sm font-bold text-muted-foreground">{t("common.close", { defaultValue: "Close" })}</button>
            </div>
          </div>
        ) : null}

        {customize && item ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center">
            <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
              <p className="font-extrabold">{item.name}</p>
              {item.category ? <p className="mt-1 text-sm text-muted-foreground">{localizeDishCategory(item.category, lang, item.name)}</p> : null}
              {groups.map((group) => (
                <div key={group.id} className="mt-3">
                  <p className="text-sm font-bold">{group.name}{group.required ? " *" : ""}</p>
                  {group.options.map((option) => (
                    <label key={option.id} className="mt-1 flex items-center gap-2 text-sm">
                      <input
                        type={group.maxSelect > 1 ? "checkbox" : "radio"}
                        checked={(selected[group.id] || []).includes(option.id)}
                        disabled={option.soldOut}
                        onChange={() => {
                          setSelected((prev) => {
                            const current = prev[group.id] || [];
                            if (group.maxSelect > 1) {
                              const next = current.includes(option.id) ? current.filter((id) => id !== option.id) : [...current, option.id].slice(-group.maxSelect);
                              return { ...prev, [group.id]: next };
                            }
                            return { ...prev, [group.id]: current.includes(option.id) ? [] : [option.id] };
                          });
                        }}
                      />
                      {option.name}
                    </label>
                  ))}
                </div>
              ))}
              <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t("restaurant.orderNotesPlaceholder")} className="mt-3 min-h-11 w-full rounded-xl border px-3 text-sm" />
              <button type="button" onClick={confirmCustomize} className="mt-3 min-h-12 w-full rounded-xl bg-[#008A36] font-extrabold text-white">
                {buyAfterAdd ? t("restaurant.buyNow", { defaultValue: "Buy" }) : t("restaurant.addToCart")}
              </button>
              <button type="button" onClick={() => setCustomize(false)} className="mt-2 w-full text-sm font-bold text-muted-foreground">{t("common.close", { defaultValue: "Close" })}</button>
            </div>
          </div>
        ) : null}
      </RestaurantShell>
    </RestaurantPageGate>
  );
}
