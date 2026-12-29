import { StreetAddressInput } from "@/components/StreetAddressInput";
import { newCheckoutAttempt } from "@/lib/checkoutAttempt";
import { quoteCart, shippingStreet } from "@/lib/cartQuote";
import { useQuery } from "@tanstack/react-query";
import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Trash2, ShoppingBag, ChevronDown, ChevronUp,
  Shield, Truck, CreditCard, CheckSquare, Square,
  ChevronRight, SlidersHorizontal, Tag, X, Package,
  MapPin, Phone, User, Bike, Loader2, Info,
} from "lucide-react";
import { useCart, CartItem } from "@/contexts/cart";
import { useAuth } from "@/contexts/auth";
import { useAuthRequired } from "@/components/auth/AuthRequiredModal";
import { formatPrice } from "@/lib/currency";
import { cartTotalsByCurrency, formatCompactAmount } from "@/lib/flexaCurrency";
import { readSavedCheckoutAddress, saveCheckoutAddress } from "@/lib/savedCheckoutAddress";
import { fetchUserAddresses, persistCheckoutAddress } from "@/lib/userAddressesApi";
import {
  remainingCartIds,
  saveCartStripeQueue,
  type CartStripeQueueItem,
} from "@/lib/cartStripeQueue";

/* ── Group cart items by seller ── */
function groupBySeller(items: CartItem[]): { sellerId: number; items: CartItem[] }[] {
  const map = new Map<number, CartItem[]>();
  for (const item of items) {
    const g = map.get(item.sellerId) ?? [];
    g.push(item);
    map.set(item.sellerId, g);
  }
  return Array.from(map.entries()).map(([sellerId, items]) => ({ sellerId, items }));
}

const QTY_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30];


const usd = (cents: number) => `USD ${(cents / 100).toFixed(2)}`;

/* ── Checkout modal ── */
function CheckoutModal({
  selectedItems,
  user,
  token,
  onExpired,
  onClose,
}: {
  selectedItems: CartItem[];
  user: { id?: number; name?: string; phone?: string | null; location?: string | null; country?: string | null } | null;
  token: string | null;
  onExpired: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const savedAddress = readSavedCheckoutAddress(user?.id);
  const [name, setName] = useState(savedAddress.name ?? user?.name ?? "");
  const [phone, setPhone] = useState(savedAddress.phone ?? user?.phone ?? "");
  const [city, setCity] = useState(savedAddress.city ?? user?.location ?? "");
  const [street, setStreet] = useState(savedAddress.street ?? "");
  const [region, setRegion] = useState(savedAddress.region ?? "");
  const [zip, setZip] = useState(savedAddress.zip ?? "");
  const [apartment, setApartment] = useState("");
  const [country, setCountry] = useState((user as any)?.country ?? "");
  const [savedAddressId, setSavedAddressId] = useState<number | null>(null);
  const [addressHydrated, setAddressHydrated] = useState(false);
  useEffect(() => {
    if (!token) { onExpired(); return; }
    let active = true;
    const timeout = setTimeout(() => {
      active = false;
      setAddressHydrated(true);
    }, 10000);
    void fetchUserAddresses(token, "delivery")
      .then(({ defaultAddress }) => {
        if (!active) return;
        if (!defaultAddress) {
          setAddressHydrated(true);
          return;
        }
        setSavedAddressId(defaultAddress.id);
        setName(defaultAddress.fullName);
        setPhone(defaultAddress.phone);
        setCity(defaultAddress.city);
        setStreet(defaultAddress.street);
        setRegion(defaultAddress.region);
        setZip(defaultAddress.postalCode || "");
        setApartment(defaultAddress.apartment || "");
        setCountry(defaultAddress.country);
        setAddressHydrated(true);
      })
      .catch(() => { if (active) setAddressHydrated(true); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); };
  }, [token]);

  /** Save valid address on blur / continue even if cart checkout is abandoned later. */
  const saveCartAddressNow = useCallback(() => {
    if (!token) return;
    if (!name.trim() || !phone.trim() || !street.trim() || !city.trim() || !region.trim() || !country.trim()) return;
    saveCheckoutAddress(user?.id, {
      name: name.trim(),
      phone: phone.trim(),
      street: street.trim(),
      city: city.trim(),
      region: region.trim(),
      zip: zip.trim(),
    });
    void persistCheckoutAddress(token, user?.id, {
      name: name.trim(),
      phone: phone.trim(),
      street: street.trim(),
      apartment: apartment.trim() || undefined,
      city: city.trim(),
      region: region.trim(),
      zip: zip.trim() || undefined,
      country: country.trim(),
    }, { existingId: savedAddressId }).then((addr) => {
      if (addr?.id) setSavedAddressId(addr.id);
    });
  }, [token, user?.id, name, phone, street, apartment, city, region, zip, country, savedAddressId]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [destination, setDestination] = useState("");
  const currentDestination = JSON.stringify([city.trim(), country.trim()]);
  useEffect(() => {
    const timer = setTimeout(() => setDestination(currentDestination), 350);
    return () => clearTimeout(timer);
  }, [currentDestination]);
  const ready = !!token && addressHydrated && !!city.trim() && !!country.trim()
    && selectedItems.length > 0 && destination === currentDestination;
  const estimate = useQuery({
    queryKey: ["market-cart-quote", user?.id, currentDestination,
      selectedItems.map(i => [i.listingId, i.quantity ?? 1])],
    enabled: ready,
    retry: false,
    staleTime: 0,
    refetchInterval: 240000,
    queryFn: ({ signal }) => quoteCart(selectedItems, city, country, token!, signal),
  });
  useEffect(() => {
    if (ready && !estimate.isFetching && estimate.error?.message === "AUTH_REQUIRED") onExpired();
  }, [ready, estimate.isFetching, estimate.error]);
  const quote = ready && !estimate.isFetching && !estimate.isError ? estimate.data : undefined;
  const describeError = (message: string) => message
    .replace(/OUT_OF_STOCK|INSUFFICIENT_STOCK|SINGLE_QUANTITY_ONLY|INVALID_QUANTITY/g, t("cart.quantityUnavailable"))
    .replace("Shipping country must match listing country", t("cart.countryMismatch"))
    .replace("Total changed. Review your cart before paying.", t("cart.quoteChanged"));
  const quoteUnavailable = !quote?.lines.length;
  /** Pro Max: cart checkout is Stripe-only (one session per listing; resume queue after success). */
  const payMethod = "stripe" as const;
  const [stripeProgress, setStripeProgress] = useState<string | null>(null);
  const submitLock = useRef(false);
  const [checkoutAttemptId] = useState(newCheckoutAttempt);

  const groups = groupBySeller(selectedItems);

  const handleStripeSequential = async () => {
    if (!token || !user?.id) { onExpired(); return; }
    if (!quote?.lines.length) return;
    const queueItems: CartStripeQueueItem[] = selectedItems.map((item, index) => ({
      expectedTotalCents: quote.lines[index]!.total,
      deliveryMethod:quote.lines[index]!.deliveryMethod,
      listingId: item.listingId,
      sellerId: item.sellerId,
      quantity: item.quantity ?? 1,
      title: item.title,
      price: item.price,
    }));
    const shipping = {
      shippingName: name.trim(),
      shippingPhone: phone.trim(),
      shippingStreet: shippingStreet(street, apartment),
      shippingCity: city.trim(),
      shippingRegion: region.trim() || undefined,
      shippingZip: zip.trim() || undefined,
      shippingCountry: country.trim() || user?.country || undefined,
    };

    const item = selectedItems[0]!;
    setStripeProgress(
      t("cart.stripeSequentialProgress", {
        defaultValue: `Stripe card 1/${selectedItems.length}: ${item.title.slice(0, 40)}`,
        current: 1,
        total: selectedItems.length,
        title: item.title.slice(0, 40),
      }),
    );
    const res = await fetch("/api/stripe/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        listingId: item.listingId,
        quantity: item.quantity ?? 1,
        checkoutAttemptId,
        expectedTotalCents: quote.lines[0]!.total,
        ...shipping,
        deliveryMethod: quote.lines[0]!.deliveryMethod,
      }),
    });
    if (res.status === 401) { onExpired(); return; }
    const data = await res.json();
    if (!res.ok || !data.url || !data.sessionId) {
      throw new Error(data.error || t("cart.stripeCheckoutFailed", { defaultValue: "Stripe checkout failed" }));
    }
    // Persist full queue before first redirect so /checkout/success can continue.
    if (!saveCartStripeQueue({
      sessionId: data.sessionId,
      buyerId: user.id,
      items: queueItems,
      index: 0,
      shipping,
      deliveryMethod: quote.lines[0]!.deliveryMethod,
      savedAt: Date.now(),
    })) throw new Error(t("cart.storageRequired"));
    window.location.assign(data.url as string);
  };

  const handleConfirm = async () => {
    if (submitLock.current || loading) return;
    if (!name.trim() || !phone.trim() || !city.trim() || !street.trim() || !region.trim() || !country.trim()) {
      setError(t("cart.requiredFields")); return;
    }
    submitLock.current = true;
    setLoading(true);
    setError("");
    setStripeProgress(null);
    try {
      saveCartAddressNow();
      await handleStripeSequential();
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? describeError(err.message) : t("cart.networkError"));
      setStripeProgress(null);
      void estimate.refetch();

    } finally {
      setLoading(false);
      submitLock.current = false;
    }
  };

  const purple = "#f97316";
  const border = "#e2e8f0";

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center" style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)" }}>
      <div className="w-full max-w-lg rounded-t-3xl overflow-y-auto" style={{ background: "#ffffff", maxHeight: "92vh" }}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3" style={{ borderBottom: `1px solid ${border}` }}>
          <div>
            <p className="font-black text-gray-900 text-[15px]">{t("cart.confirmOrder")}</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {t(selectedItems.length === 1 && groups.length === 1 ? "cart.itemsSellers" : "cart.itemsSellers_plural", {
                items: selectedItems.length,
                sellers: groups.length,
              })} {quote && usd(quote.total)}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={loading} className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "#f1f5f9" }} aria-label={t("cart.closeCheckout")}>
            <X className="h-4 w-4 text-gray-600" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* Seller groups summary */}
          <div className="space-y-2">
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wide">{t("cart.orderSummary")}</p>
            {groups.map(({ sellerId, items }) => {

              return (
                <div key={sellerId} className="flex items-center gap-3 p-3 rounded-2xl" style={{ background: "#f8fafc", border: `1px solid ${border}` }}>
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: "#fff7ed" }}>
                    <Package className="h-4 w-4" style={{ color: purple }} />
                  </div>
                  <div className="flex-1 min-w-0">

                    {items.map(item => {
                      const line = quote?.lines.find(l => l.listingId === item.listingId);
                      return <p key={item.listingId} className="text-xs text-gray-600">
                        {item.title} × {item.quantity ?? 1} · {line ? usd(line.total) : "…"}
                      </p>;
                    })}

                  </div>
                  <div className="text-right">
                    <div className="flex items-center gap-1 text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-lg">
                      <Bike className="h-3 w-3" /> {t("cart.motorcycle")}
                    </div>

                  </div>
                </div>
              );
            })}
          </div>

          {/* Shipping form — hydrated from server default; saves on blur even if checkout abandoned */}
          <div className="space-y-2.5">
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wide">{t("cart.deliveryAddress")}</p>
            {addressHydrated && savedAddressId && (
              <p className="text-[11px] text-emerald-700 bg-emerald-50 rounded-lg px-2.5 py-1.5" data-testid="cart-saved-address-hint">
                {t("cart.usingSavedAddress", { defaultValue: "Using your saved default delivery address. Edit below if needed." })}
              </p>
            )}
            {[
              { key: "fullName", label: t("cart.fullName"), value: name, set: setName, icon: <User className="h-4 w-4" />, required: true, autoComplete: "name" },
              { key: "phone", label: t("cart.phone"), value: phone, set: setPhone, icon: <Phone className="h-4 w-4" />, required: true, autoComplete: "tel" },
              { key: "street", label: t("cart.street", { defaultValue: "Street address" }), value: street, set: setStreet, icon: <MapPin className="h-4 w-4" />, required: true, autoComplete: "street-address" },
              { key: "apartment", label: t("checkout.apartment", { defaultValue: "Apartment / Building (optional)" }), value: apartment, set: setApartment, icon: <MapPin className="h-4 w-4" />, required: false, autoComplete: "address-line2" },
              { key: "city", label: t("cart.city"), value: city, set: setCity, icon: <MapPin className="h-4 w-4" />, required: true, autoComplete: "address-level2" },
              { key: "region", label: t("cart.region", { defaultValue: "State / Department" }), value: region, set: setRegion, icon: <MapPin className="h-4 w-4" />, required: true, autoComplete: "address-level1" },
              { key: "postalCode", label: t("listing.zipLabel", { defaultValue: "Postal code" }), value: zip, set: setZip, icon: <MapPin className="h-4 w-4" />, required: false, autoComplete: "postal-code" },
              { key: "country", label: t("auth.country", { defaultValue: "Country" }), value: country, set: setCountry, icon: <MapPin className="h-4 w-4" />, required: true, autoComplete: "country-name" },
            ].map(f => (
              <div key={f.key} className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl" style={{ border: `1.5px solid ${f.required && !f.value.trim() && error ? "#fca5a5" : border}`, background: "#f8fafc" }}>
                <span className="text-gray-400">{f.icon}</span>
                {f.key === "street" ? <StreetAddressInput value={street} country={country} token={token}
                  disabled={!addressHydrated || loading} placeholder={f.label} testId="cart-input-street"
                  className="w-full bg-transparent text-sm outline-none text-gray-900 placeholder-gray-400"
                  onChange={v => { setError(""); setStreet(v); }} onSelect={a => { setError(""); setStreet(a.street); setCity(a.city); setRegion(a.region); setZip(a.postalCode); }} />
                : <input
                  value={f.value}
                  disabled={!addressHydrated || loading}
                  onChange={e => { setError(""); f.set(e.target.value); }}
                  onBlur={saveCartAddressNow}
                  placeholder={f.label}
                  autoComplete={f.autoComplete}
                  className="flex-1 bg-transparent text-sm outline-none text-gray-900 placeholder-gray-400"
                  data-testid={`cart-input-${f.key}`}
                />}
              </div>
            ))}
          </div>

          {/* Price breakdown */}
          <div className="rounded-xl p-3.5 space-y-2" style={{ background: "#f8fafc", border: `1px solid ${border}` }}>
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wide mb-2">{t("cart.priceSummary")}</p>
            {quote ? <>
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">{t("cart.productsCount", { count: selectedItems.length })}</span>
              <span>{usd(quote.product)}</span>
            </div>
            {quote.lines.map(line => (
              <div key={line.listingId} className="flex justify-between gap-2 text-sm">
                <span className="truncate">{t("cart.deliveryLabel")} · {line.title}</span>
                <span className="whitespace-nowrap">{usd(line.delivery)}</span>
              </div>
            ))}
            <div className="flex justify-between text-sm">
              <span>{t("listing.checkoutBuyerFee")}</span>
              <span>{usd(quote.fees)}</span>
            </div>

            <div className="border-t pt-2 mt-1 flex justify-between" style={{ borderColor: border }}>
              <span className="font-black text-gray-900 text-sm">{t("cart.estimatedTotal")}</span>
              <span className="font-black">{usd(quote.total)}</span>
            </div>
            </> : ready && estimate.isError ? (
              <div role="alert" className="text-sm text-red-700">
                {estimate.error instanceof TypeError ? t("cart.networkError") : describeError(estimate.error?.message || t("cart.networkError"))}
                <button type="button" className="ml-2 underline" onClick={() => void estimate.refetch()}>{t("common.tryAgain")}</button>
              </div>
            ) : <p>{!city.trim() || !country.trim() ? t("cart.addCityForEstimate") : t("cart.estimatingDelivery")}</p>}

          </div>

          {/* Payment: Stripe card only — sequential per listing with resume queue after success */}
          <div className="space-y-2" data-testid="cart-payment-method">
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wide">{t("cart.paymentMethod", { defaultValue: "Payment method" })}</p>
            <button
              type="button"
              data-testid="cart-pay-stripe"
              className="w-full h-10 rounded-xl text-xs font-bold border"
              style={{ background: "#eef2ff", borderColor: "#635BFF", color: "#4338ca" }}
            >
              {t("cart.stripeCard", { defaultValue: "Card (Stripe)" })}
            </button>
            <p className="text-xs leading-relaxed" style={{ color: "#64748b" }} data-testid="cart-stripe-sequential-note">
              {t("cart.stripeSequentialNote", {
                defaultValue:
                  "Card checkout pays one listing at a time via Stripe. After each payment you continue to the next item in your cart.",
              })}
            </p>
          </div>

          {error && (
            <p className="text-sm font-bold text-red-600 text-center px-2 py-2 rounded-xl" style={{ background: "#fee2e2" }}>{error}</p>
          )}
          {stripeProgress && (
            <p className="text-xs font-semibold text-indigo-700 text-center" data-testid="cart-stripe-progress">{stripeProgress}</p>
          )}

          {/* Total + confirm */}
          <div className="space-y-2 pb-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={loading || quoteUnavailable}
              data-testid="button-cart-place-order"
              className="w-full h-11 rounded-xl font-bold text-white text-sm transition-all active:scale-[0.98] disabled:opacity-60"
              style={loading || quoteUnavailable ? { background: "#e2e8f0", color: "#94a3b8", cursor: "not-allowed" } : {
                background: payMethod === "stripe"
                  ? "linear-gradient(135deg, #635BFF 0%, #4F46E5 100%)"
                  : "linear-gradient(135deg, #f97316 0%, #ea580c 100%)",
                boxShadow: payMethod === "stripe"
                  ? "0 2px 12px rgba(99,91,255,0.28)"
                  : "0 2px 12px rgba(249,115,22,0.28)",
              }}
            >
              {loading
                ? <span className="flex items-center justify-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {t("cart.processing")}</span>
                : quote?.lines[0] ? `${t("cart.stripeCard", { defaultValue: "Stripe" })} · ${usd(quote.lines[0].total)}`
                  : t("cart.confirmOrder")

              }
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Cart() {
  const { t } = useTranslation();
  const { user, isLoading, token, logout } = useAuth();
  const { requireAuth } = useAuthRequired();
  const [, setLocation] = useLocation();
  const { items, removeItem, clearCart, updateQuantity } = useCart();
  const onExpired = () => {
    setShowCheckout(false);
    logout();
    const next = "/cart?checkout=1&ids=" + [...selected].join(",");
    setLocation("/auth/login?next=" + encodeURIComponent(next));
  };

  const [selected, setSelected] = useState<Set<number>>(() => new Set(items.map(i => i.listingId)));
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [promoNote, setPromoNote] = useState(false);
  const [activeFilter, setActiveFilter] = useState<"all" | "selected">("all");
  const [showCheckout, setShowCheckout] = useState(false);
  // Guests may view a local cart; checkout requires authentication.
  useEffect(() => {
    if (isLoading || user) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("checkout") === "1") {
      requireAuth({ action: "checkout", next: "/cart?" + sp.toString() });
    }
  }, [user, isLoading, requireAuth]);

  useEffect(() => {
    if (!user || isLoading) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("checkout") === "1" && items.length > 0) {
      if (!token) { onExpired(); return; }
      if (sp.get("remaining") === "1" || sp.has("ids")) {
        const requested = sp.get("remaining") === "1"
          ? remainingCartIds(user.id)
          : (sp.get("ids") ?? "").split(",").map(Number);
        const ids = requested.filter(id => items.some(i => i.listingId === id));
        window.history.replaceState(null, "", "/cart");
        setSelected(new Set(ids));
        if (!ids.length) return;
      } else {
        window.history.replaceState(null, "", "/cart");
      }
      setShowCheckout(true);
    }
  }, [user, isLoading, items.length, token]);

  useEffect(() => {
    setSelected(prev => {
      const ids = new Set(items.map(i => i.listingId));
      const next = new Set<number>();
      for (const id of prev) if (ids.has(id)) next.add(id);
      return next;
    });
  }, [items]);

  const selectedItems = items.filter(i => selected.has(i.listingId));

  const allSelected = items.length > 0 && selected.size === items.length;
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(items.map(i => i.listingId)));
  const toggleItem = (id: number) => setSelected(prev => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n;
  });
  const handleRemove = (id: number) => {
    removeItem(id);
    setSelected(prev => { const n = new Set(prev); n.delete(id); return n; });
  };
  const handleClearAll = () => { clearCart(); setSelected(new Set()); setShowClearConfirm(false); };

  const currencyTotals = cartTotalsByCurrency(selectedItems.map(item => ({ ...item, quantity: item.quantity ?? 1 })));
  const subtotalLabel = currencyTotals.map(row => formatCompactAmount(row.total, row.currency)).join(" + ");

  const displayItems = activeFilter === "selected" ? items.filter(i => selected.has(i.listingId)) : items;
  const groups = groupBySeller(displayItems);
  const sellerCount = new Set(selectedItems.map(i => i.sellerId)).size;

  /* ── Styles ── */
  const bg = "#f8fafc";
  const card = "#ffffff";
  const border = "#e2e8f0";
  const muted = "#64748b";
  const accent = "#f97316";
  const forest = "#146C43";
  const forestBtn = "linear-gradient(135deg, #146C43 0%, #0F5434 100%)";
  const accentBtn = "linear-gradient(135deg, #f97316 0%, #ea580c 100%)";

  return (
    <div className="min-h-screen bg-background md:mx-auto md:max-w-[1100px]" style={{ background: bg }} data-testid="cart-desktop-shell">

      {/* ══ STICKY HEADER ══ */}
      <div
        className="sticky top-0 z-30"
        style={{ background: "rgba(248,250,252,0.97)", backdropFilter: "blur(14px)", borderBottom: `1px solid ${border}` }}
      >
        <div className="flex items-center gap-2.5 px-4 py-2.5">
          <button onClick={toggleAll} className="flex-shrink-0">
            {allSelected
              ? <CheckSquare className="h-5 w-5" style={{ color: forest }} />
              : <Square className="h-5 w-5" style={{ color: muted }} />
            }
          </button>
          <span className="text-xs font-bold text-gray-900">{t("cart.selectAll")}</span>

          <button
            onClick={() => setShowClearConfirm(true)}
            className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-xl"
            style={{ background: "#f1f5f9" }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" style={{ color: muted }} />
          </button>
        </div>

        <div className="flex gap-1.5 px-4 pb-2.5 overflow-x-auto scrollbar-none">
          {[
            { key: "all",      label: t("cart.filterAll", { count: items.length }) },
            { key: "selected", label: t("cart.filterSelected", { count: selected.size }) },
          ].map(f => (
            <button
              key={f.key}
              onClick={() => setActiveFilter(f.key as "all" | "selected")}
              className="flex-shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all"
              style={activeFilter === f.key ? {
                background: forestBtn, color: "white",
                boxShadow: "0 2px 12px rgba(20,108,67,0.28)",
              } : {
                background: "#f1f5f9",
                border: `1px solid ${border}`,
                color: muted,
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* ══ EMPTY STATE ══ */}
      {items.length === 0 && (
        <div className="flex flex-col items-center justify-center px-6 py-24 text-center">
          <div
            className="w-24 h-24 rounded-3xl flex items-center justify-center mb-6"
            style={{ background: "#ECFDF5", border: "1px solid #A7F3D0" }}
          >
            <ShoppingBag className="h-10 w-10" style={{ color: forest }} />
          </div>
          <p className="text-xl font-black text-gray-900 mb-2">{t("cart.emptyTitle")}</p>
          <p className="text-sm mb-8 max-w-sm" style={{ color: muted }}>{t("cart.emptySubtitle")}</p>
          <button
            type="button"
            onClick={() => setLocation("/")}
            className="px-6 h-11 rounded-2xl font-bold text-white text-sm"
            style={{ background: forestBtn, boxShadow: "0 2px 12px rgba(20,108,67,0.28)" }}
            data-testid="button-cart-empty-cta"
          >
            {t("cart.emptyCta")}
          </button>
        </div>
      )}

      {/* ══ ITEM GROUPS ══ */}
      {items.length > 0 && (
        <div className="pb-40">
          {groups.length === 0 && (
            <p className="text-center py-10 text-sm" style={{ color: muted }}>{t("cart.noItemsFilter")}</p>
          )}

          {groups.map(({ sellerId, items: groupItems }, gi) => {
            const shippingLabel = t("cart.deliveryFeePending");

            return (
              <div key={sellerId} className="mb-1.5">
                {/* Seller header */}
                <div
                  className="flex items-center gap-2 px-4 py-2"
                  style={{ background: "#f0fdf4", borderBottom: `1px solid ${border}`, borderTop: gi > 0 ? `1px solid ${border}` : undefined }}
                >
                  <Bike className="h-3 w-3 text-green-600 flex-shrink-0" />
                  <span className="text-[11px] font-semibold text-green-800 truncate flex-1">
                    {shippingLabel}
                  </span>

                </div>

                {groupItems.map(item => {
                  const qty = item.quantity ?? 1;
                  const img = item.image ?? `https://placehold.co/100x100/f97316/white?text=${encodeURIComponent(item.title.slice(0, 2))}`;
                  const isSel = selected.has(item.listingId);

                  return (
                    <div
                      key={item.listingId}
                      className="relative px-3 py-2.5"
                      style={{
                        background: isSel ? "rgba(236,253,245,0.65)" : card,
                        borderBottom: `1px solid ${border}`,
                        borderLeft: isSel ? `2px solid rgba(20,108,67,0.45)` : "2px solid transparent",
                      }}
                    >
                      <div className="flex gap-2.5 items-start">
                        <button type="button" onClick={() => toggleItem(item.listingId)} className="mt-1 flex-shrink-0" aria-label={isSel ? t("cart.deselectItem") : t("cart.selectItem")}>
                          {isSel
                            ? <CheckSquare className="h-5 w-5" style={{ color: forest }} />
                            : <Square className="h-5 w-5" style={{ color: muted }} />
                          }
                        </button>
                        <Link href={`/listings/${item.listingId}`} className="flex-shrink-0">
                          <img
                            src={img}
                            alt=""
                            loading="lazy"
                            className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-lg object-cover"
                            style={{ border: `1px solid ${border}` }}
                            onError={e => { (e.target as HTMLImageElement).src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='%23f3f4f6'/%3E%3C/svg%3E"; }}
                          />
                        </Link>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start gap-2">
                            <Link href={`/listings/${item.listingId}`} className="flex-1 min-w-0">
                              <p className="text-[13px] font-bold leading-snug line-clamp-2" style={{ color: "#0f172a" }}>
                                {item.title}
                              </p>
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleRemove(item.listingId)}
                              className="w-8 h-8 flex items-center justify-center rounded-lg flex-shrink-0"
                              style={{ background: "rgba(239,68,68,0.08)" }}
                              aria-label={t("cart.removeFromCart")}
                              data-testid={`button-remove-cart-${item.listingId}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" style={{ color: "#ef4444" }} />
                            </button>
                          </div>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            <span className="text-[15px] font-black tabular-nums" style={{ color: "#0f172a" }}>
                              {formatPrice(item.price, item.country, item.currency)}
                            </span>
                            {qty > 1 && (
                              <span className="text-[11px] font-semibold tabular-nums" style={{ color: muted }}>
                                ×{qty} = {formatPrice(item.price * qty, item.country, item.currency)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between mt-2">
                            <span className="text-[10px] font-semibold" style={{ color: muted }}>
                              {t("cart.itemTotal")} <span className="tabular-nums" style={{ color: "#0f172a" }}>{formatPrice(item.price * qty, item.country, item.currency)}</span>
                            </span>
                            <div className="relative">
                              <label className="sr-only" htmlFor={`cart-qty-${item.listingId}`}>{t("cart.quantity")}</label>
                              <select
                                id={`cart-qty-${item.listingId}`}
                                value={qty}
                                onChange={e => updateQuantity(item.listingId, parseInt(e.target.value, 10))}
                                className="appearance-none text-xs font-bold pl-2.5 pr-7 py-1.5 rounded-lg outline-none cursor-pointer min-h-[36px]"
                                style={{ background: "#f1f5f9", border: `1px solid ${border}`, color: "#0f172a" }}
                                data-testid={`select-cart-qty-${item.listingId}`}
                              >
                                {QTY_OPTIONS.map(n => (
                                  <option key={n} value={n} style={{ background: "#ffffff", color: "#0f172a" }}>{n}</option>
                                ))}
                              </select>
                              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 pointer-events-none" style={{ color: muted }} />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}

          {activeFilter === "all" && selected.size < items.length && selected.size > 0 && (
            <div className="flex items-center gap-3 px-4 py-3 my-1">
              <div className="flex-1 h-px" style={{ background: border }} />
              <p className="text-[11px] text-center font-semibold flex-shrink-0 px-2" style={{ color: muted }}>
                {t("cart.unselectedSeparator")}
              </p>
              <div className="flex-1 h-px" style={{ background: border }} />
            </div>
          )}

          <button
            type="button"
            onClick={() => setPromoNote(true)}
            className="mx-4 my-2 p-3 rounded-xl flex items-start gap-2.5 w-[calc(100%-2rem)] text-left"
            style={{ background: "#fff7ed", border: `1px solid #fed7aa` }}
          >
            <Tag className="h-4 w-4 flex-shrink-0 mt-0.5" style={{ color: "#f97316" }} />
            <span className="text-xs leading-snug" style={{ color: "#9a3412" }}>
              {promoNote
                ? t("cart.promoDetailsNote")
                : t("cart.promoTapDetails", { placeholder: t("cart.promoPlaceholder") })}
            </span>
            <Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" style={{ color: "#f97316" }} />
          </button>

          <div
            className="mx-4 my-2 p-3 rounded-2xl flex flex-wrap items-center justify-center gap-3"
            style={{ background: "#ECFDF5", border: "1px solid #A7F3D0" }}
          >
            <div className="flex items-center gap-1.5 text-[10px] font-bold" style={{ color: "#065F46" }}>
              <Shield className="h-3 w-3" style={{ color: forest }} /> {t("cart.securePayment")}
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold" style={{ color: muted }}>
              <Truck className="h-3 w-3" style={{ color: "#3b82f6" }} /> {t("cart.deliveryEstimateBadge")}
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold" style={{ color: muted }}>
              <CreditCard className="h-3 w-3" style={{ color: accent }} /> {t("cart.stripeCard", { defaultValue: "Card (Stripe)" })}
            </div>
          </div>

          <div className="px-4 pb-2">
            <button
              type="button"
              onClick={() => setLocation("/")}
              className="w-full h-10 rounded-xl text-sm font-bold text-gray-700"
              style={{ background: "#f1f5f9", border: `1px solid ${border}` }}
              data-testid="button-continue-shopping"
            >
              {t("cart.continueShopping")}
            </button>
          </div>
        </div>
      )}

      {/* Escape the scroll container's paint containment so fixed means viewport-fixed. */}
      {items.length > 0 && createPortal(
        <div
          data-testid="cart-checkout-bar"
          className="fixed left-0 right-0 z-[60]"
          style={{
            bottom: "calc(56px + env(safe-area-inset-bottom, 0px))",
            background: "rgba(248,250,252,0.98)",
            backdropFilter: "blur(20px)",
            borderTop: `1px solid rgba(20,108,67,0.22)`,
            boxShadow: "0 -4px 24px rgba(0,0,0,0.07)",
          }}
        >
          {summaryExpanded && (
            <div
              className="px-4 pt-3 pb-2 space-y-2 max-w-lg mx-auto rounded-2xl mt-2"
              style={{ background: "#ECFDF5", border: "1px solid #A7F3D0" }}
            >
              <div className="flex justify-between text-sm">
                <span style={{ color: muted }}>{t("cart.subtotal", { count: selectedItems.length })}</span>
                {currencyTotals.length > 1 ? (
                  <span className="text-right font-bold text-gray-900 tabular-nums space-y-0.5">
                    {currencyTotals.map((row) => (
                      <div key={row.currency}>{formatCompactAmount(row.total, row.currency)}</div>
                    ))}
                  </span>
                ) : (
                  <span className="font-bold text-gray-900 tabular-nums">
                    {currencyTotals[0]
                      ? formatCompactAmount(currencyTotals[0].total, currencyTotals[0].currency)
                      : "—"}
                  </span>
                )}
              </div>
              <p className="text-xs">{t("cart.deliveryFeePending")}</p>

            </div>
          )}

          <div
            className="flex items-center gap-3 px-4 py-2 max-w-lg mx-auto cursor-pointer"
            onClick={() => setSummaryExpanded(p => !p)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setSummaryExpanded(p => !p); }}
          >
            {sellerCount > 1 && (
              <span className="text-[10px] font-bold px-2 py-1 rounded-md" style={{ background: "#eff6ff", color: "#2563eb" }}>
                {t("cart.sellersCount", { count: sellerCount })}
              </span>
            )}
            <div className="flex items-center gap-1.5 ml-auto">
              <span className="text-sm text-right font-black text-gray-900 tabular-nums">
                {subtotalLabel || "—"}

              </span>
              {summaryExpanded
                ? <ChevronDown className="h-4 w-4" style={{ color: muted }} />
                : <ChevronUp className="h-4 w-4" style={{ color: muted }} />
              }
            </div>
          </div>

          <div className="px-4 pb-2.5 max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => {
                if (selectedItems.length === 0) return;
                if (!user) {
                  requireAuth({
                    action: "checkout",
                    next: "/cart?checkout=1&ids=" + [...selected].join(","),
                    title: t("authGate.signInToContinue", { defaultValue: "Sign in to continue" }),
                  });
                  return;
                }
                if (!token) { onExpired(); return; }
                setShowCheckout(true);
              }}
              disabled={selectedItems.length === 0}
              data-testid="button-proceed-checkout"
              className="w-full flex items-center justify-center gap-2 px-4 h-11 rounded-xl font-bold text-sm transition-all active:scale-[0.98] disabled:opacity-60"
              style={selectedItems.length === 0 ? {
                background: "#e2e8f0", color: "#94a3b8", cursor: "not-allowed",
              } : {
                background: forestBtn,
                color: "#fff",
                boxShadow: "0 2px 10px rgba(20,108,67,0.28)",
              }}
            >
              {selectedItems.length === 0 ? (
                <span>{t("cart.selectToCheckout")}</span>

              ) : (
                <>
                  <span>{t("cart.orderButton", { count: selectedItems.length })}</span>

                </>
              )}
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Keep cart dialogs above the body-level checkout bar. */}
      {showCheckout && user && createPortal(
        <CheckoutModal
          selectedItems={selectedItems}

          user={user}
          token={token}
          onExpired={onExpired}
          onClose={() => setShowCheckout(false)}
        />,
        document.body
      )}

      {/* ══ CLEAR CONFIRM MODAL ══ */}
      {showClearConfirm && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-5" style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(8px)" }}>
          <div className="rounded-3xl p-6 w-full max-w-sm space-y-4" style={{ background: "#ffffff", border: `1px solid ${border}`, boxShadow: "0 20px 60px rgba(0,0,0,0.15)" }}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: "#fee2e2" }}>
                <Trash2 className="h-5 w-5" style={{ color: "#ef4444" }} />
              </div>
              <div>
                <p className="font-black text-gray-900 text-sm">{t("cart.clearTitle")}</p>
                <p className="text-xs" style={{ color: muted }}>{t("cart.clearSubtitle")}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowClearConfirm(false)} className="flex-1 py-3 rounded-2xl text-sm font-bold text-gray-700" style={{ background: "#f1f5f9", border: `1px solid ${border}` }}>
                {t("cart.cancel")}
              </button>
              <button onClick={handleClearAll} className="flex-1 py-3 rounded-2xl text-sm font-black text-white" style={{ background: "linear-gradient(135deg, #ef4444, #dc2626)" }}>
                {t("cart.clearConfirm")}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
