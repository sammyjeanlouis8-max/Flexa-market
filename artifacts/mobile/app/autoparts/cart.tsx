import { useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createAutopartsOrder,
  formatAutopartsMoney,
  payAutopartsOrder,
  verifyAutopartsOrderPayment,
} from "@/lib/autopartsApi";
import {
  clearAutopartsCart,
  readAutopartsCart,
  removeAutopartsCartItem,
  updateAutopartsCartQty,
  type AutopartsCartItem,
} from "@/lib/autopartsCart";
import { presentAutopartsPayment } from "@/lib/autopartsStripePay";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsCartScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsCartItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRows(await readAutopartsCart());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function checkout() {
    if (!token || !user) {
      router.push("/auth/login" as any);
      return;
    }
    if (!rows.length || busy) return;
    setBusy(true);
    setError(null);
    const created: number[] = [];
    try {
      for (const row of rows) {
        const order = await createAutopartsOrder(
          { listingId: row.listingId, quantity: row.quantity, fulfillmentMode: "pickup" },
          { token },
        );
        created.push(order.id);
        const paid = await payAutopartsOrder(order.id, {}, { token });
        const secret = paid.payment?.clientSecret as string | null;
        if (secret) {
          const result = await presentAutopartsPayment({
            clientSecret: secret,
            orderId: order.id,
            token,
            country: user.country,
          });
          if (result.status === "completed" || result.status === "pending_verification") {
            await verifyAutopartsOrderPayment(order.id, { token });
          }
        }
        await removeAutopartsCartItem(row.listingId);
      }
      await clearAutopartsCart();
      if (created.length === 1) router.replace(`/autoparts/order/${created[0]}` as any);
      else router.replace("/autoparts/orders" as any);
    } catch (e: any) {
      setError(e?.message || t("autoparts_checkoutFailed") || "Checkout failed");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_cart") || "Cart"}>
      {rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_cartEmpty") || "Your Auto Parts cart is empty."}</Text>
      ) : (
        rows.map((row) => (
          <View key={row.listingId} style={styles.card}>
            <Text style={styles.title}>{row.title}</Text>
            <Text style={styles.price}>{formatAutopartsMoney(row.price * row.quantity, row.currency)}</Text>
            <View style={styles.row}>
              <Pressable
                style={styles.qtyBtn}
                onPress={() => void updateAutopartsCartQty(row.listingId, row.quantity - 1).then(setRows)}
              >
                <Text style={styles.qtyText}>−</Text>
              </Pressable>
              <Text style={styles.qtyValue}>{row.quantity}</Text>
              <Pressable
                style={styles.qtyBtn}
                onPress={() => void updateAutopartsCartQty(row.listingId, row.quantity + 1).then(setRows)}
              >
                <Text style={styles.qtyText}>+</Text>
              </Pressable>
              <Pressable onPress={() => void removeAutopartsCartItem(row.listingId).then(setRows)}>
                <Text style={styles.remove}>{t("autoparts_remove") || "Remove"}</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {rows.length ? (
        <Pressable
          testID="autoparts-cart-checkout"
          style={[styles.cta, busy && { opacity: 0.6 }]}
          disabled={busy}
          onPress={() => void checkout()}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>{t("autoparts_checkout") || "Checkout"}</Text>}
        </Pressable>
      ) : null}
      <Pressable onPress={() => router.push("/autoparts/orders" as any)}>
        <Text style={styles.link}>{t("autoparts_tabOrders") || "My Orders"}</Text>
      </Pressable>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink },
  price: { marginTop: 4, fontWeight: "800", color: T.greenSoft },
  row: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  qtyBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: T.border,
  },
  qtyText: { fontWeight: "800", color: T.ink },
  qtyValue: { fontWeight: "800", color: T.ink, minWidth: 20, textAlign: "center" },
  remove: { marginLeft: "auto", color: "#B91C1C", fontWeight: "700" },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", marginTop: 8 },
  cta: {
    marginTop: 12,
    backgroundColor: T.greenSoft,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  ctaText: { color: "#fff", fontWeight: "800" },
  link: { marginTop: 14, textAlign: "center", color: T.greenSoft, fontWeight: "700" },
});
