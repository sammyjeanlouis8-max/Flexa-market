import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchDigitalOrder,
  fetchDigitalOrderFiles,
  patchDigitalOrder,
  postDigitalOrderFile,
  type DigitalOrder,
  type DigitalOrderFile,
} from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function DigitalOrderDetailScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const orderId = Number(params.id);

  const [order, setOrder] = useState<DigitalOrder | null>(null);
  const [files, setFiles] = useState<DigitalOrderFile[]>([]);
  const [deliveryUrls, setDeliveryUrls] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !Number.isFinite(orderId) || orderId < 1) {
      setOrder(null);
      return;
    }
    setError(null);
    const [o, f] = await Promise.all([
      fetchDigitalOrder(orderId, { token }),
      fetchDigitalOrderFiles(orderId, { token }),
    ]);
    setOrder(o);
    setFiles(f);
  }, [token, orderId]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: any) => setError(e?.message || tr("Order not found")))
      .finally(() => setLoading(false));
  }, [load]);

  const sellerId = Number(order?.seller_id ?? order?.sellerId);
  const isSeller = Number.isFinite(sellerId) && sellerId === Number(user?.id);

  async function deliver() {
    if (!token || !deliveryUrls[0]) return;
    setBusy(true);
    setError(null);
    try {
      for (const url of deliveryUrls) {
        const name = url.split("/").pop() || "delivery.bin";
        await postDigitalOrderFile(
          orderId,
          {
            objectPath: url,
            fileName: name.slice(0, 120),
            mimeType: "application/octet-stream",
            kind: "delivery",
          },
          { token },
        );
      }
      await patchDigitalOrder(orderId, { status: "delivered" }, { token });
      setDeliveryUrls([]);
      await load();
    } catch (e: any) {
      setError(e?.message || tr("Deliver failed"));
    } finally {
      setBusy(false);
    }
  }

  async function confirmReceived() {
    if (!token) return;
    setBusy(true);
    try {
      await patchDigitalOrder(orderId, { status: "completed" }, { token });
      await load();
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || tr("Failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ServicesShell title={t("services_orderDetail") || "Order detail"} scroll={false}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} testID="digital-order-detail">
        <Pressable onPress={() => router.push("/services/digital/orders" as any)} style={{ marginBottom: 12 }}>
          <Text style={styles.back}>
            ← {t("services_myDigitalOrders") || "My digital orders"}
          </Text>
        </Pressable>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error || !order ? (
          <Text style={styles.err}>{error || tr("Not found")}</Text>
        ) : (
          <>
            <Text style={styles.title}>
              {order.listing_title || order.listingTitle || tr("Order #{0}", order.id)}
            </Text>
            <Text style={styles.meta}>
              #{order.id} · {order.status} ·{" "}
              {((Number(order.amount_cents ?? order.amountCents) || 0) / 100).toFixed(2)}{" "}
              {order.currency || "USD"}
            </Text>
            {order.requirements ? (
              <View style={styles.box}>
                <Text style={styles.boxLabel}>
                  {t("services_orderRequirements") || "Requirements"}
                </Text>
                <Text style={styles.boxBody}>{order.requirements}</Text>
              </View>
            ) : null}

            <Text style={styles.section}>{t("services_deliverables") || "Deliverables"}</Text>
            {files.length === 0 ? (
              <Text style={styles.muted}>{t("services_noFilesYet") || "No files yet."}</Text>
            ) : (
              files.map((f) => (
                <View key={f.id} style={styles.fileRow}>
                  <Feather name="file" size={16} color={T.green} />
                  <Text style={styles.fileName} numberOfLines={1}>
                    {f.fileName || f.file_name || tr("File {0}", f.id)}
                  </Text>
                  {f.downloadUrl ? (
                    <Pressable onPress={() => void Linking.openURL(f.downloadUrl!)}>
                      <Text style={styles.open}>{t("services_openFile") || "Open"}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))
            )}

            {isSeller && ["confirmed", "in_progress", "revision_requested", "pending_payment"].includes(order.status) ? (
              <View style={styles.deliverBox} testID="digital-deliver-panel">
                <Text style={styles.boxLabel}>
                  {t("services_deliverWork") || "Deliver work"}
                </Text>
                <NativePhotoField
                  token={token}
                  value={deliveryUrls}
                  onChange={setDeliveryUrls}
                  max={3}
                  multiple
                  label={t("services_deliveryFiles") || "Upload delivery files"}
                  testID="digital-delivery-files"
                />
                <Pressable
                  style={[styles.btn, (busy || !deliveryUrls.length) && { opacity: 0.5 }]}
                  disabled={busy || !deliveryUrls.length}
                  onPress={() => void deliver()}
                  testID="digital-deliver"
                >
                  {busy ? (
                    <ActivityIndicator color={T.white} />
                  ) : (
                    <Text style={styles.btnText}>
                      {t("services_markDelivered") || "Deliver & mark delivered"}
                    </Text>
                  )}
                </Pressable>
              </View>
            ) : null}

            {!isSeller && order.status === "delivered" ? (
              <Pressable
                style={[styles.btn, busy && { opacity: 0.5 }]}
                disabled={busy}
                onPress={() => void confirmReceived()}
                testID="digital-confirm-received"
              >
                <Text style={styles.btnText}>
                  {t("services_confirmReceived") || "Confirm received"}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  back: { color: T.muted, fontSize: 13, fontWeight: "600" },
  title: { fontSize: 20, fontWeight: "900", color: T.ink },
  meta: { marginTop: 6, fontSize: 13, color: T.muted },
  section: { marginTop: 20, marginBottom: 8, fontWeight: "800", color: T.ink },
  muted: { color: T.muted, fontSize: 13 },
  box: {
    marginTop: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    padding: 12,
  },
  boxLabel: { fontWeight: "800", color: T.ink, marginBottom: 6, fontSize: 13 },
  boxBody: { color: T.ink, fontSize: 13, lineHeight: 18 },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.line,
  },
  fileName: { flex: 1, fontSize: 13, color: T.ink, fontWeight: "600" },
  open: { color: T.green, fontWeight: "800", fontSize: 12 },
  deliverBox: {
    marginTop: 18,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    padding: 12,
    gap: 10,
  },
  btn: {
    marginTop: 14,
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "800" },
  err: { color: "#b91c1c", marginTop: 16 },
});
