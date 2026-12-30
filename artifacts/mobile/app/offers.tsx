/**
 * Native Offers — list + accept / reject / counter.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import { formatMoney } from "@/lib/orderUi";
import {
  acceptCounter,
  acceptOffer,
  counterOffer,
  fetchOffers,
  rejectOffer,
  type Offer,
} from "@/lib/offersApi";
import { useScreenText } from "@/hooks/useScreenText";

type Tab = "received" | "sent";

const FOREST = colors.flexaGreen;
const FOREST_DEEP = "#105D33";
const MINT = colors.flexaEmeraldLight;
const ORANGE = colors.flexaOrange;

function statusChip(status: string): { label: string; bg: string; color: string } {
  switch (status) {
    case "pending":
      return { label: "Pending", bg: "#FEF3C7", color: "#B45309" };
    case "accepted":
      return { label: "Accepted", bg: MINT, color: FOREST_DEEP };
    case "rejected":
      return { label: "Rejected", bg: "#FEE2E2", color: "#B91C1C" };
    case "counter":
      return { label: "Counter", bg: "#DBEAFE", color: "#1D4ED8" };
    default:
      return { label: status, bg: "#F1F5F9", color: "#475569" };
  }
}

export default function OffersScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { token, isLoading: authLoading } = useAuth();
  const [tab, setTab] = useState<Tab>("received");
  const [sent, setSent] = useState<Offer[]>([]);
  const [received, setReceived] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [counterFor, setCounterFor] = useState<Offer | null>(null);
  const [counterAmount, setCounterAmount] = useState("");
  const [counterMsg, setCounterMsg] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      try {
        const data = await fetchOffers({ token });
        setSent(data.sent);
        setReceived(data.received);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load offers"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load("initial");
    }, [authLoading, token, router, load]),
  );

  const rows = tab === "received" ? received : sent;
  const pendingReceived = received.filter((o) => o.status === "pending").length;
  const counterSent = sent.filter((o) => o.status === "counter").length;

  const heroPending = useMemo(
    () => (tab === "received" ? pendingReceived : counterSent),
    [tab, pendingReceived, counterSent],
  );

  const run = async (id: number, fn: () => Promise<unknown>) => {
    setBusyId(id);
    try {
      await fn();
      await load("refresh");
    } catch (e) {
      Alert.alert(tr("Action failed"), e instanceof Error ? e.message : tr("Try again"));
    } finally {
      setBusyId(null);
    }
  };

  const renderItem = ({ item }: { item: Offer }) => {
    const isReceived = tab === "received";
    const chip = statusChip(item.status);
    const party = isReceived ? item.buyerName : item.sellerName;
    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <Pressable
            testID="auto-offers-f4cf07c4"
            style={styles.listingRow}
            onPress={() => router.push(`/listing/${item.listingId}`)}
          >
            {item.listingImage ? (
              <Image source={{ uri: item.listingImage }} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={[styles.thumb, styles.thumbEmpty]}>
                <Feather name="tag" size={18} color={FOREST} />
              </View>
            )}
            <View style={styles.listingMeta}>
              <Text style={styles.title} numberOfLines={2}>
                {item.listingTitle || tr("Listing #{0}", item.listingId)}
              </Text>
              {party ? (
                <Text style={styles.party} numberOfLines={1}>
                  {isReceived ? tr("From {0}", party) : tr("To {0}", party)}
                </Text>
              ) : null}
            </View>
            <Feather name="chevron-right" size={16} color="#94A3B8" />
          </Pressable>
          <View style={styles.amountRow}>
            <View>
              <Text style={styles.amountLabel}>{tr("Offer")}</Text>
              <Text style={styles.amount}>{formatMoney(item.amount, item.listingCurrency)}</Text>
            </View>
            <View style={[styles.statusChip, { backgroundColor: chip.bg }]}>
              <Text style={[styles.statusChipText, { color: chip.color }]}>{tr(chip.label)}</Text>
            </View>
          </View>
          {item.counterAmount != null ? (
            <View style={styles.counterRow}>
              <Feather name="repeat" size={14} color="#1D4ED8" />
              <Text style={styles.counterText}>
                {tr("Counter")} {formatMoney(item.counterAmount, item.listingCurrency)}
              </Text>
            </View>
          ) : null}
          {item.listingPrice != null && (
            <Text style={styles.amountLabel}>{t("uiListPrice")} · {formatMoney(item.listingPrice, item.listingCurrency)}</Text>
          )}
          {item.message ? <Text style={styles.msg}>{item.message}</Text> : null}
        </View>

        {isReceived && item.status === "pending" ? (
          <View style={styles.actions}>
            <Pressable
              testID="auto-offers-944b3071"
              style={[styles.btn, styles.btnOk]}
              disabled={busyId === item.id}
              onPress={() => void run(item.id, () => acceptOffer(item.id, { token: token! }))}
            >
              <Text style={styles.btnText}>{tr("Accept")}</Text>
            </Pressable>
            <Pressable
              testID="auto-offers-b87303a2"
              style={[styles.btn, styles.btnNeutral]}
              disabled={busyId === item.id}
              onPress={() => {
                setCounterFor(item);
                setCounterAmount(String(item.amount));
                setCounterMsg("");
              }}
            >
              <Text style={[styles.btnText, { color: FOREST }]}>{tr("Counter")}</Text>
            </Pressable>
            <Pressable
              testID="auto-offers-d46cbba4"
              style={[styles.btn, styles.btnDanger]}
              disabled={busyId === item.id}
              onPress={() => void run(item.id, () => rejectOffer(item.id, { token: token! }))}
            >
              <Text style={styles.btnText}>{tr("Reject")}</Text>
            </Pressable>
          </View>
        ) : null}

        {!isReceived && item.status === "accepted" && (
          <Pressable
            testID={`offer-checkout-${item.id}`}
            accessibilityRole="button"
            style={[styles.btnOk, styles.payOffer]}
            onPress={() => router.push({
              pathname: "/stripe-checkout",
              params: { listingId: String(item.listingId), offerId: String(item.id), quantity: "1" },
            })}
          >
            <Text style={styles.btnText}>{t("uiReviewOffer")}</Text>
          </Pressable>
        )}
        {!isReceived && item.status === "counter" ? (
          <Pressable
            testID="auto-offers-bae9c537"
            style={[styles.btn, styles.btnOk, { marginTop: 12 }]}
            disabled={busyId === item.id}
            onPress={() => void run(item.id, () => acceptCounter(item.id, { token: token! }))}
          >
            <Text style={styles.btnText}>{tr("Accept counter")}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  const listHeader = (
  <>
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>{tr("Negotiations")}</Text>
        <Text style={styles.heroTitle}>{tr("Offers")}</Text>
        <Text style={styles.heroSub}>
          {tr("Review offers on your listings or follow up on bids you sent.")}
        </Text>
        <View style={styles.kpiRow}>
          <View style={styles.kpiChip}>
            <Text style={styles.kpiValue}>{received.length}</Text>
            <Text style={styles.kpiLabel}>{tr("Received")}</Text>
          </View>
          <View style={styles.kpiChip}>
            <Text style={styles.kpiValue}>{sent.length}</Text>
            <Text style={styles.kpiLabel}>{tr("Sent")}</Text>
          </View>
          <View style={styles.kpiChip}>
            <Text style={styles.kpiValue}>{pendingReceived + counterSent}</Text>
            <Text style={styles.kpiLabel}>{tr("Action needed")}</Text>
          </View>
        </View>
      </View>

      <View style={styles.tabs}>
        {(["received", "sent"] as Tab[]).map((t) => {
          const badge = t === "received" ? pendingReceived : counterSent;
          const on = tab === t;
          return (
            <Pressable
              testID="auto-offers-44aa9389"
              key={t}
              style={[styles.tab, on && styles.tabOn]}
              onPress={() => setTab(t)}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]}>
                {t === "received" ? tr("Received") : tr("Sent")}
              </Text>
              {badge > 0 ? (
                <View style={[styles.tabBadge, on && styles.tabBadgeOn]}>
                  <Text style={[styles.tabBadgeText, on && styles.tabBadgeTextOn]}>{badge}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {heroPending > 0 ? (
        <View style={styles.pendingBanner}>
          <Feather name="inbox" size={14} color={FOREST_DEEP} />
          <Text style={styles.pendingBannerText}>
            {tab === "received"
              ? tr("{0} pending offer(s) need a response", heroPending)
              : tr("{0} counter(s) awaiting your reply", heroPending)}
          </Text>
        </View>
      ) : null}
    </>
  );

  return (
    <View style={styles.root}>
      <AppHeader title={tr("Offers")} showBrand={false} showBack showCart={false} />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          ListHeaderComponent={listHeader}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather name="tag" size={28} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>
                {error ? tr("Could not load offers") : tr("No offers in this tab")}
              </Text>
              <Text style={styles.emptySub}>
                {error ||
                  (tab === "received"
                    ? tr("When buyers send offers on your listings, they appear here.")
                    : tr("Offers you make on listings show up under Sent."))}
              </Text>
              {error ? (
                <Pressable style={styles.btnOk} onPress={() => void load("initial")}>
                  <Text style={[styles.btnText, { paddingHorizontal: 16 }]}>{tr("Retry")}</Text>
                </Pressable>
              ) : (
                <Pressable
                  style={styles.ctaOutline}
                  onPress={() => router.replace("/")}
                >
                  <Text style={styles.ctaOutlineText}>{tr("Browse listings")}</Text>
                </Pressable>
              )}
            </View>
          }
        />
      )}

      <Modal visible={!!counterFor} transparent animationType="slide">
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="auto-offers-9ef5fd00" style={styles.backdrop} onPress={() => setCounterFor(null)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{tr("Counter offer")}</Text>
          <TextInput
            style={styles.input}
            value={counterAmount}
            onChangeText={setCounterAmount}
            keyboardType="decimal-pad"
            placeholder={tr("Amount")}
            placeholderTextColor="#94A3B8"
          />
          <TextInput
            style={[styles.input, { marginTop: 10 }]}
            value={counterMsg}
            onChangeText={setCounterMsg}
            placeholder={tr("Message (optional)")}
            placeholderTextColor="#94A3B8"
          />
          <Pressable
            testID="auto-offers-8bd2ba66"
            style={[styles.btn, styles.btnOk, { marginTop: 14 }]}
            onPress={() => {
              if (!counterFor || !token) return;
              const amount = Number(counterAmount);
              if (!Number.isFinite(amount) || amount <= 0) {
                Alert.alert(tr("Invalid amount"), tr("Enter a positive counter amount."));
                return;
              }
              void run(counterFor.id, () =>
                counterOffer(counterFor.id, amount, counterMsg.trim() || undefined, { token }),
              ).then(() => setCounterFor(null));
            }}
          >
            <Text style={styles.btnText}>{tr("Send counter")}</Text>
          </Pressable>
          <Pressable testID="auto-offers-23ee1d4f" style={styles.cancel} onPress={() => setCounterFor(null)}>
            <Feather name="x" size={16} color="#64748B" />
            <Text style={{ color: "#64748B", fontWeight: "600" }}>{tr("Cancel")}</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  hero: {
    marginTop: 4,
    marginBottom: 12,
    borderRadius: 20,
    padding: 16,
    backgroundColor: FOREST,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", marginTop: 4 },
  heroSub: {
    fontSize: 13,
    color: "rgba(255,255,255,0.88)",
    marginTop: 6,
    lineHeight: 18,
  },
  kpiRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  kpiChip: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  kpiValue: { fontSize: 18, fontWeight: "900", color: "#FFFFFF" },
  kpiLabel: { fontSize: 10, fontWeight: "700", color: "rgba(255,255,255,0.85)", marginTop: 2 },
  tabs: { flexDirection: "row", paddingBottom: 10, gap: 8 },
  tab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  tabOn: { backgroundColor: FOREST_DEEP, borderColor: FOREST_DEEP },
  tabText: { fontWeight: "800", color: "#475569", fontSize: 14 },
  tabTextOn: { color: "#fff" },
  tabBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  tabBadgeOn: { backgroundColor: "#FFFFFF" },
  tabBadgeText: { fontSize: 11, fontWeight: "900", color: "#FFFFFF" },
  tabBadgeTextOn: { color: FOREST_DEEP },
  pendingBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: MINT,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  pendingBannerText: { flex: 1, fontSize: 13, fontWeight: "700", color: FOREST_DEEP },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 12, paddingTop: 0 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 12,
    overflow: "hidden",
  },
  cardTop: { gap: 10 },
  listingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  thumb: { width: 56, height: 56, borderRadius: 14, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  listingMeta: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  party: { marginTop: 2, fontSize: 12, color: "#64748B", fontWeight: "600" },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  amountLabel: { fontSize: 11, fontWeight: "700", color: "#64748B", textTransform: "uppercase" },
  amount: { fontSize: 20, fontWeight: "900", color: FOREST_DEEP },
  statusChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  statusChipText: { fontSize: 11, fontWeight: "800", textTransform: "capitalize" },
  counterRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  counterText: { fontSize: 13, fontWeight: "700", color: "#1D4ED8" },
  msg: {
    fontSize: 13,
    color: "#334155",
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 10,
    lineHeight: 18,
  },
  actions: { flexDirection: "row", gap: 8, marginTop: 4 },
  btn: { flex: 1, borderRadius: 14, paddingVertical: 11, alignItems: "center" },
  payOffer: { minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 14, marginTop: 12 },
  btnOk: { backgroundColor: FOREST },
  btnNeutral: { backgroundColor: MINT, borderWidth: 1, borderColor: "#A7F3D0" },
  btnDanger: { backgroundColor: "#EF4444" },
  btnText: { color: "#fff", fontWeight: "800" },
  emptyCard: {
    alignItems: "center",
    padding: 28,
    gap: 10,
    marginTop: 8,
    borderRadius: 20,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  emptySub: { fontSize: 14, color: "#475569", textAlign: "center", lineHeight: 20 },
  ctaOutline: {
    marginTop: 8,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: FOREST,
    backgroundColor: "#FFFFFF",
  },
  ctaOutlineText: { color: FOREST, fontWeight: "800", fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)" },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
  },
  sheetTitle: { fontSize: 17, fontWeight: "800", marginBottom: 12, color: "#0F172A" },
  input: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: "#0F172A",
  },
  cancel: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
  },
});