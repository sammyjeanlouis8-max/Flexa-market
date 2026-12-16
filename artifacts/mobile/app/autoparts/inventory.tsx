import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { OwnerManageBar } from "@/components/owner/OwnerManageBar";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchAutopartsListings,
  formatAutopartsMoney,
  publishAutopartsListing,
  unpublishAutopartsListing,
  deleteAutopartsListing,
  updateAutopartsListing,
  createAutopartsListingFitment,
  type AutopartsListing,
} from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsInventoryScreen() {
  const { t, tx } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { storeId } = useLocalSearchParams<{ storeId?: string }>();
  const [rows, setRows] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editPrice, setEditPrice] = useState("");
  const [editStock, setEditStock] = useState("");
  const [editFitment, setEditFitment] = useState("");

  const load = useCallback(async () => {
    setError(null);
    const r = await fetchAutopartsListings(
      { storeId: storeId ? Number(storeId) : undefined, limit: 100 },
      { token },
    );
    setRows(r);
  }, [storeId, token]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => {
          setRows([]);
          setError(e?.message || "Error");
        })
        .finally(() => setLoading(false));
    }, [load]),
  );

  async function run(id: number, fn: () => Promise<unknown>) {
    setBusyId(id);
    setError(null);
    try {
      const result = (await fn()) as { hidden?: boolean; message?: string } | undefined;
      await load();
      if (result?.hidden) {
        Alert.alert(
          tx("autoparts_listingHiddenTitle", "Product hidden"),
          tx(
            "autoparts_listingHiddenBody",
            result.message ||
              "This product has orders, so it was hidden from the store instead of deleted.",
          ),
        );
      }
    } catch (e: any) {
      setError(e?.message || "Action failed");
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(item: AutopartsListing) {
    setEditingId(item.id);
    setEditPrice(String(item.price ?? ""));
    setEditStock(String((item as any).stockQty ?? (item as any).quantity ?? ""));
    const fit =
      (item as any).fitmentSummary ||
      [(item as any).vehicleMake, (item as any).vehicleModel, (item as any).vehicleYear]
        .filter(Boolean)
        .join(" ");
    setEditFitment(String(fit || ""));
  }

  async function saveEdit(item: AutopartsListing) {
    const body: Record<string, unknown> = {
      price: Number(editPrice) || item.price,
    };
    if (editStock.trim()) {
      const qty = Math.max(0, Math.floor(Number(editStock) || 0));
      body.quantity = qty;
      body.stockQty = qty;
    }
    if (editFitment.trim()) {
      body.fitmentNotes = editFitment.trim();
      body.compatibilityNotes = editFitment.trim();
    }
    await run(item.id, async () => {
      await updateAutopartsListing(item.id, body, { token });
      const bits = editFitment.trim().split(/\s+/).filter(Boolean);
      if (bits.length >= 2) {
        await createAutopartsListingFitment(
          item.id,
          { make: bits[0], model: bits.slice(1).join(" "), status: "verified" },
          { token },
        );
      }
    });
    setEditingId(null);
  }

  return (
    <AutopartsShell title={t("autoparts_inventory") || "Inventaire"}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load()
                .catch((e: Error) => setError(e.message))
                .finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <Pressable testID="auto-inventory-db77afde"
          style={styles.addBtn}
          onPress={() =>
            router.push(
              (storeId ? `/autoparts/add-product?storeId=${storeId}` : "/autoparts/add-product") as any,
            )
          }
        >
          <Text style={styles.addBtnText}>{t("autoparts_addProduct") || "Add product"}</Text>
        </Pressable>

        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{t("autoparts_emptyInventoryBody") || "Inventaire vide."}</Text>
        ) : (
          rows.map((item) => {
            const published = String(item.status).toLowerCase() === "published";
            return (
              <View key={item.id} style={styles.row}>
                <Pressable testID="auto-inventory-8c92c881" onPress={() => router.push(`/autoparts/product/${item.id}` as any)}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.meta}>
                    {formatAutopartsMoney(item.price, item.currency)} · {item.status}
                  </Text>
                </Pressable>

                {editingId === item.id ? (
                  <View style={styles.editBox}>
                    <TextInput
                      style={styles.input}
                      value={editPrice}
                      onChangeText={setEditPrice}
                      placeholder="Price"
                      placeholderTextColor={T.muted}
                      keyboardType="decimal-pad"
                    />
                    <TextInput
                      style={styles.input}
                      value={editStock}
                      onChangeText={setEditStock}
                      placeholder="Stock qty"
                      placeholderTextColor={T.muted}
                      keyboardType="number-pad"
                    />
                    <TextInput
                      style={styles.input}
                      value={editFitment}
                      onChangeText={setEditFitment}
                      placeholder="Vehicle compatibility (make/model/year)"
                      placeholderTextColor={T.muted}
                    />
                    <OwnerManageBar
                      busy={busyId === item.id}
                      accent={T.accent}
                      actions={[
                        { key: "edit", label: "Save", onPress: () => void saveEdit(item) },
                        { key: "unpublish", label: "Cancel", onPress: () => setEditingId(null) },
                      ]}
                    />
                  </View>
                ) : (
                  <OwnerManageBar
                    busy={busyId === item.id}
                    accent={T.accent}
                    actions={[
                      { key: "edit", onPress: () => startEdit(item) },
                      {
                        key: published ? "unpublish" : "publish",
                        onPress: () =>
                          void run(item.id, () =>
                            published
                              ? unpublishAutopartsListing(item.id, { token })
                              : publishAutopartsListing(item.id, { token }),
                          ),
                      },
                      {
                        key: "preview",
                        onPress: () => router.push(`/autoparts/product/${item.id}` as any),
                      },
                      {
                        key: "photos",
                        onPress: () => router.push(`/autoparts/add-product?editId=${item.id}` as any),
                      },
                      {
                        key: "delete",
                        onPress: () =>
                          Alert.alert(
                            tx("autoparts_deleteTitle", "Delete product?"),
                            tx(
                              "autoparts_deleteBody",
                              "Removes the product when it has no orders. Products with orders are hidden instead.",
                            ),
                            [
                              { text: tx("common_cancel", "Cancel"), style: "cancel" },
                              {
                                text: tx("common_delete", "Delete"),
                                style: "destructive",
                                onPress: () =>
                                  void run(item.id, () =>
                                    deleteAutopartsListing(item.id, { token }),
                                  ),
                              },
                            ],
                          ),
                      },
                    ]}
                  />
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  addBtn: {
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 12,
  },
  addBtnText: { color: "#fff", fontWeight: "900" },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", marginBottom: 8 },
  editBox: { marginTop: 10, gap: 8 },
  input: {
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: T.ink,
  },
});
