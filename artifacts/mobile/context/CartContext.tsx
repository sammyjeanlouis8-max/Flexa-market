/**
 * Native shopping cart — mirrors marketplace local cart persistence.
 * Persist each pending Stripe order together with its original cart line.
 */
import { finishCartOrder, restorePending, type PendingOrder } from "@/lib/cartSettlement";
import { AppState } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { fetchListingPaymentStatus } from "@/lib/stripeCheckoutApi";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  cartTotalsByCurrency,
  type CartCurrencyTotal,
} from "@/lib/flexaCurrency";

export type CartItem = {
  listingId: number;
  title: string;
  price: number;
  currency: string | null;
  image: string | null;
  country: string | null;
  city: string | null;
  sellerId: number;
  quantity: number;
};

// A new in-memory identity on every add protects against a delayed checkout
// response arriving after removal and re-addition. Symbols are not serialized.
const identity = Symbol("cartLine");
type StoredLine = CartItem & { [identity]: symbol; pending?: PendingOrder[] };

type CartContextType = {
  items: CartItem[];
  ready: boolean;
  addItem: (item: Omit<CartItem, "quantity"> & { quantity?: number }) => void;
  trackCheckout: (orderId: number, listingId: number, quantity: number) => Promise<void>;
  forgetCheckout: (orderId: number, listingId: number) => void;
  settleCheckout: (orderId: number, listingId: number) => void;
  removeItem: (listingId: number) => void;
  clearCart: () => void;
  isInCart: (listingId: number) => boolean;
  updateQuantity: (listingId: number, qty: number) => void;
  /** Number of distinct line items */
  count: number;
  /** Sum of quantity across lines */
  totalUnits: number;
  /**
   * Naive sum of price*qty across currencies — do NOT use for checkout.
   * Prefer `totalsByCurrency` which never mixes ISO currencies.
   */
  subtotal: number;
  /** Separate totals per original listing currency */
  totalsByCurrency: CartCurrencyTotal[];
  /** True when cart contains more than one ISO currency */
  hasMixedCurrencies: boolean;
  itemsForCountry: (country: string) => CartItem[];
};

const STORAGE_KEY = "flexamarket_cart";

const CartContext = createContext<CartContextType>({
  items: [],
  ready: false,
  addItem: () => {},
  trackCheckout: async () => {},
  forgetCheckout: () => {},
  settleCheckout: () => {},
  removeItem: () => {},
  clearCart: () => {},
  isInCart: () => false,
  updateQuantity: () => {},
  count: 0,
  totalUnits: 0,
  subtotal: 0,
  totalsByCurrency: [],
  hasMixedCurrencies: false,
  itemsForCountry: () => [],
});

export function isValidCartQuantity(quantity: number): boolean {
  return Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= 30;
}

function normalize(raw: unknown): StoredLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row: any) => {
      const listingId = Number(row?.listingId);
      const sellerId = Number(row?.sellerId);
      const price = Number(row?.price);
      if (!listingId || !sellerId || !Number.isFinite(price)) return null;
      const qtyRaw = Number(row?.quantity);
      const quantity = isValidCartQuantity(qtyRaw) ? qtyRaw : 1;
      return {
        [identity]: Symbol(),
        pending: restorePending(row.pending),
        listingId,
        title: String(row?.title ?? "Listing"),
        price,
        currency: row?.currency ?? "USD",
        image: row?.image ?? null,
        country: row?.country ?? null,
        city: row?.city ?? null,
        sellerId,
        quantity,
      } as StoredLine;
    })
    .filter(Boolean) as StoredLine[];
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth();
  const buyerId = user?.id;
  const [items, renderItems] = useState<StoredLine[]>([]);
  const current = useRef<StoredLine[]>([]);
  const writes = useRef(Promise.resolve());
  // Serialize snapshots so a delayed save cannot resurrect a cleared line.
  const setItems = useCallback((change: (prev: StoredLine[]) => StoredLine[]) => {
    const next = change(current.current);
    if (next === current.current) return writes.current;
    current.current = next;
    renderItems(next);
    const write = writes.current.then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)));
    writes.current = write.catch(() => {});
    return write;
  }, []);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!cancelled && raw) {
          current.current = normalize(JSON.parse(raw));
          renderItems(current.current);
        }
      } catch {
        /* empty cart */
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const addItem = useCallback(
    (item: Omit<CartItem, "quantity"> & { quantity?: number }) => {
      if (buyerId != null && item.sellerId === buyerId) return;
      // Match website cart: adding an existing listing is a no-op (qty via updateQuantity).
      setItems((prev) => {
        if (prev.some((i) => i.listingId === item.listingId)) return prev;
        return [
          ...prev,
          {
            [identity]: Symbol(),
            listingId: item.listingId,
            title: item.title,
            price: item.price,
            currency: item.currency,
            image: item.image,
            country: item.country,
            city: item.city,
            sellerId: item.sellerId,
            quantity: isValidCartQuantity(item.quantity ?? 1)
              ? (item.quantity ?? 1)
              : 1,
          },
        ];
      });
    },
    [setItems, buyerId],
  );

  const trackCheckout = useCallback(async (orderId: number, listingId: number, quantity: number) => {
    const original = items.find(item => item.listingId === listingId);
    if (!original) return; // Direct purchase outside the cart.
    if (!buyerId || !Number.isSafeInteger(orderId) || orderId <= 0 || !isValidCartQuantity(quantity)) {
      throw new Error("Invalid checkout");
    }
    await setItems(prev => prev.map(item => {
      if (item[identity] !== original[identity]) return item;
      const pending = (item.pending ?? []).filter(o => o.orderId !== orderId);
      return { ...item, pending: [...pending, { orderId, buyerId, quantity }] };
    }));
  }, [buyerId, items, setItems]);

  const finishCheckout = useCallback((orderId: number, listingId: number, paid: boolean) => {
    void setItems(prev => finishCartOrder(prev, buyerId, orderId, listingId, paid));
  }, [buyerId, setItems]);
  const settleCheckout = useCallback((id: number, listingId: number) =>
    finishCheckout(id, listingId, true), [finishCheckout]);
  const forgetCheckout = useCallback((id: number, listingId: number) =>
    finishCheckout(id, listingId, false), [finishCheckout]);

  // The confirmation screen may never remount after Android kills the app.
  useEffect(() => {
    if (!ready || !token || !buyerId) return;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { controller?.abort(); clearTimeout(timer); };
    const resume = () => {
      stop();
      controller = new AbortController();
      const { signal } = controller;
      const check = async (remaining: number) => {
        let retry = false;
        for (const item of current.current) {
          for (const order of item.pending ?? []) {
            if (signal.aborted) return;
            if (order.buyerId !== buyerId) continue;
            try {
              const status = await fetchListingPaymentStatus(order.orderId, { token, signal });
              if (signal.aborted) return;
              if (status.listingId !== item.listingId) continue;
              if (["completed", "paid", "succeeded"].includes(status.paymentStatus)) {
                settleCheckout(order.orderId, item.listingId);
              } else if (["failed", "canceled", "cancelled", "expired", "refunded", "amount_mismatch"].includes(status.paymentStatus)) {
                forgetCheckout(order.orderId, item.listingId);
              } else retry = true;
            } catch { retry = true; }
          }
        }
        if (!signal.aborted && retry && remaining > 0) timer = setTimeout(() => void check(remaining - 1), 5000);
      };
      void check(12);
    };
    resume();
    const subscription = AppState.addEventListener("change", state => state === "active" ? resume() : stop());
    return () => { stop(); subscription.remove(); };
  }, [ready, token, buyerId, settleCheckout, forgetCheckout]);

  const removeItem = useCallback((listingId: number) => {
    setItems((prev) => prev.filter((i) => i.listingId !== listingId));
  }, [setItems]);

  const clearCart = useCallback(() => { void setItems(() => []); }, [setItems]);

  const isInCart = useCallback(
    (listingId: number) => items.some((i) => i.listingId === listingId && (buyerId == null || i.sellerId !== buyerId)),
    [items, buyerId],
  );

  const updateQuantity = useCallback((listingId: number, qty: number) => {
    if (qty < 1) {
      setItems((prev) => prev.filter((i) => i.listingId !== listingId));
      return;
    }
    if (!isValidCartQuantity(qty)) return;
    setItems((prev) =>
      prev.map((i) =>
        i.listingId === listingId ? { ...i, quantity: qty } : i,
      ),
    );
  }, [setItems]);

  // Expose products only, never other accounts' pending order IDs.
  const products = useMemo<CartItem[]>(() => items
    .filter(item => buyerId == null || item.sellerId !== buyerId)
    .map(({ pending: _pending, [identity]: _key, ...item }) => item), [items, buyerId]);
  const itemsForCountry = useCallback(
    (country: string) =>
      products.filter(
        (i) => !i.country || i.country.toLowerCase() === country.toLowerCase(),
      ),
    [products],
  );

  const value = useMemo<CartContextType>(() => {
    const totalsByCurrency = cartTotalsByCurrency(products);
    const subtotal = products.reduce((s, i) => s + i.price * i.quantity, 0);
    const totalUnits = products.reduce((s, i) => s + i.quantity, 0);
    return {
      items: products,
      ready,
      addItem,
      trackCheckout,
      forgetCheckout,
      settleCheckout,
      removeItem,
      clearCart,
      isInCart,
      updateQuantity,
      count: products.length,
      totalUnits,
      subtotal: Math.round(subtotal * 100) / 100,
      totalsByCurrency,
      hasMixedCurrencies: totalsByCurrency.length > 1,
      itemsForCountry,
    };
  }, [
    products,
    items,
    ready,
    addItem,
    trackCheckout,
    forgetCheckout,
    settleCheckout,
    removeItem,
    clearCart,
    isInCart,
    updateQuantity,
    itemsForCountry,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  return useContext(CartContext);
}
