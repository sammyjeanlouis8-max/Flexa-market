import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Heart, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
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
import { cartConflictsWithRestaurant, cartTotals, clearRestaurantCart, getRestaurantCart, upsertCartLine } from "@/lib/restaurantCart";
import { formatDishAvailabilityLine } from "@/lib/restaurantAvailability";
import { localizeDishCategory } from "@/lib/restaurantCountryCuisines";
import { useAuth } from "@/contexts/auth";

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
  const actionsRef = useRef<HTMLDivElement | null>(null);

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
        setCartCount(cart && cart.restaurantId === restaurantId ? cartTotals(cart, 0).itemCount : 0);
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

  useEffect(() => {
    if (cartCount < 1) return;
    actionsRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [cartCount]);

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
        quantity: 1,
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
      <RestaurantShell dense>
        <div className={`mx-auto max-w-3xl px-4 pt-3 ${cartCount > 0 ? "pb-40" : "pb-28"}`} data-testid="restaurant-dish-page">
          <button type="button" onClick={() => setLocation(restaurantId ? `/restaurant/${restaurantId}` : "/restaurant")} className="mb-3 inline-flex items-center gap-1 text-sm font-bold text-[hsl(152,55%,28%)]">
            <ArrowLeft className="h-4 w-4" />
            {t("common.back", { defaultValue: "Back" })}
          </button>
          {loading ? <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p> : null}
          {error ? <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p> : null}
          {item && restaurant ? (
            <>
              <div className="relative overflow-hidden rounded-2xl bg-neutral-100">
                {photos.length ? (
                  <img src={photos[photoIndex]} alt={item.name} className="aspect-[4/3] w-full object-cover" data-testid="restaurant-dish-gallery" />
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center"><UtensilsCrossed className="h-10 w-10 text-muted-foreground" /></div>
                )}
                {photos.length > 1 ? (
                  <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
                    {photos.map((photo, index) => (
                      <button key={photo} type="button" aria-label={`${item.name} ${index + 1}`} onClick={() => setPhotoIndex(index)} className={`h-2.5 w-2.5 rounded-full ${index === photoIndex ? "bg-white" : "bg-white/50"}`} />
                    ))}
                  </div>
                ) : null}
              </div>
              <Link href={`/restaurant/${restaurant.id}`} className="mt-4 block text-sm font-bold text-muted-foreground">{restaurant.name}</Link>
              <h1 className="mt-1 text-2xl font-extrabold">{item.name}</h1>
              <p className="mt-1 text-2xl font-extrabold text-[hsl(152,55%,28%)]">{formatMoney(item.price, item.currency)}</p>
              {item.description ? <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{item.description}</p> : null}
              {item.category ? <p className="mt-2 text-sm text-muted-foreground">{localizeDishCategory(item.category, lang, item.name)}</p> : null}
              {item.ingredients ? <p className="text-sm text-muted-foreground">{t("restaurant.ingredients", { defaultValue: "Ingredients" })}: {item.ingredients}</p> : null}
              {item.allergens ? <p className="text-sm text-muted-foreground">{t("restaurant.allergens")}: {item.allergens}</p> : null}
              <p className="mt-2 text-sm text-muted-foreground">{formatDishAvailabilityLine(item, lang)}</p>

              <button type="button" onClick={() => void onLike()} data-testid="restaurant-dish-like" className={`mt-4 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-extrabold ${liked ? "border-[hsl(152,55%,28%)] bg-[hsl(152,55%,28%)] text-white" : "border-[hsl(152,55%,28%)] text-[hsl(152,55%,28%)]"}`}>
                <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} />
                {likeCount}
              </button>

              <div
                ref={actionsRef}
                className={cartCount > 0
                  ? "fixed inset-x-0 bottom-[4.75rem] z-30 mx-auto grid max-w-3xl grid-cols-2 gap-2 bg-[#F8FAFC]/95 px-4 py-2 lg:static lg:mt-4 lg:bg-transparent lg:px-0 lg:py-0"
                  : "mt-4 grid grid-cols-2 gap-2"}
              >
                <button type="button" disabled={!available || busy} onClick={() => void startOrder(false)} data-testid="restaurant-dish-add" className="min-h-12 rounded-xl border-2 border-[hsl(152,55%,28%)] font-extrabold text-[hsl(152,55%,28%)] disabled:opacity-50">
                  {available ? t("restaurant.addToCart") : t("restaurant.notOrderableNow", { defaultValue: "Unavailable" })}
                </button>
                <button type="button" disabled={!available || busy} onClick={() => void startOrder(true)} data-testid="restaurant-dish-buy" className="min-h-12 rounded-xl bg-[hsl(152,55%,28%)] font-extrabold text-white disabled:opacity-50">
                  {t("restaurant.buyNow", { defaultValue: "Buy" })}
                </button>
              </div>
              {cartCount > 0 ? <div className="h-16 lg:hidden" aria-hidden="true" /> : null}
              {message ? <p className="mt-3 text-sm font-semibold text-[hsl(152,55%,28%)]">{message}</p> : null}

              <h2 className="mt-8 text-lg font-extrabold">{t("restaurant.dishComments", { defaultValue: "Comments" })}</h2>
              <div className="mt-3 flex gap-2">
                <input
                  value={commentBody}
                  onChange={(event) => setCommentBody(event.target.value)}
                  placeholder={user ? t("restaurant.commentPlaceholder", { defaultValue: "Write a comment" }) : t("restaurant.signInToComment", { defaultValue: "Sign in to comment" })}
                  className="min-h-12 flex-1 rounded-xl border px-3 text-sm"
                  data-testid="restaurant-dish-comment-input"
                />
                <button type="button" onClick={() => void onComment()} disabled={busy} data-testid="restaurant-dish-comment-send" className="rounded-xl bg-[hsl(152,55%,28%)] px-4 font-extrabold text-white">
                  {t("restaurant.postComment", { defaultValue: "Post" })}
                </button>
              </div>
              <div className="mt-4 space-y-3">
                {comments.length === 0 ? <p className="text-sm text-muted-foreground">{t("restaurant.noDishComments", { defaultValue: "No comments yet." })}</p> : null}
                {comments.map((comment) => (
                  <article key={comment.id} className="rounded-xl bg-neutral-50 p-3" data-testid={`restaurant-dish-comment-${comment.id}`}>
                    <p className="text-sm font-extrabold">{comment.customerName || t("restaurant.customer", { defaultValue: "Customer" })}</p>
                    <p className="mt-1 text-sm">{comment.body}</p>
                    {comment.ownerReply ? <p className="mt-2 text-sm text-muted-foreground">{t("restaurant.ownerReply", { defaultValue: "Owner" })}: {comment.ownerReply}</p> : null}
                  </article>
                ))}
              </div>
            </>
          ) : null}
        </div>

        {cartCount > 0 ? (
          <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 p-3">
            <button type="button" onClick={() => setLocation("/restaurant/cart")} className="mx-auto flex min-h-12 w-full max-w-3xl items-center justify-center gap-2 rounded-2xl bg-[hsl(152,55%,28%)] font-extrabold text-white">
              <ShoppingBag className="h-4 w-4" />
              {t("restaurant.viewCart", { defaultValue: "View Cart" })} ({cartCount})
            </button>
          </div>
        ) : null}

        {customize && item ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center">
            <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
              <p className="font-extrabold">{item.name}</p>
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
              <button type="button" onClick={confirmCustomize} className="mt-3 min-h-12 w-full rounded-xl bg-[hsl(152,55%,28%)] font-extrabold text-white">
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
