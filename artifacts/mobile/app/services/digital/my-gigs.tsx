import {serviceCopy} from "@/components/services/ServiceGallery";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { GigCard } from "@/components/services/GigCard";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  deleteDigitalListing,
  fetchDigitalListings,
  updateDigitalListing,
  type DigitalListing,
} from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

type FilterKey = "all" | "published" | "draft" | "paused" | "under_review" | "rejected";

function normalizeStatus(raw?: string | null): FilterKey {
  const s = String(raw || "draft").toLowerCase();
  if(s==="rejected"||s==="under_review")return s;
  if (s === "published") return "published";
  if (s === "paused" || s === "suspended") return "paused";
  return "draft";
}

export default function MyDigitalGigsScreen() {
  const { t,lang } = useLanguage();
  const copy=serviceCopy(lang);
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<DigitalListing[]>([]);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!token) {
      setRows([]);
      setError(null);
      return;
    }
    setError(null);
    try {
      const mine = await fetchDigitalListings({ mine: true, limit: 100 }, { token });
      setRows(mine);
    } catch (e: any) {
      setError(e?.message || t("services_loadError") || "Could not load gigs");
      setRows([]);
    }
  }, [token, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const counts = useMemo(() => {
    const c = { all: rows.length, published: 0, draft: 0, paused: 0, under_review:0,rejected:0 };
    for (const r of rows) {
      const s = normalizeStatus(r.status);
      c[s] += 1;
    }
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    if (filter === "all") return rows;
    return rows.filter((r) => normalizeStatus(r.status) === filter);
  }, [rows, filter]);

  const filters: { key: FilterKey; label: string; count: number }[] = [
    { key: "all", label: t("services_gigFilterAll") || "All", count: counts.all },
    {
      key: "published",
      label: t("services_gigStatusPublished") || "Published",
      count: counts.published,
    },
    {key:"under_review",label:copy.review,count:counts.under_review},
    {key:"rejected",label:copy.rejected,count:counts.rejected},
    { key: "draft", label: t("services_draftBadge") || "Draft", count: counts.draft },
    {
      key: "paused",
      label: copy.closed,
      count: counts.paused,
    },
  ];

  async function setStatus(gig: DigitalListing, status: "published" | "draft" | "paused") {
    if (!token) return;
    setBusyId(gig.id);
    try {
      await updateDigitalListing(gig.id, { status }, { token });
      setRows((prev) => prev.map((r) => (r.id === gig.id ? { ...r, status } : r)));
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  function confirmDelete(gig: DigitalListing) {
    if (!token) return;
    Alert.alert(
      t("common_delete") || "Delete",
      t("services_confirmDeleteGig") ||
        `Delete “${gig.title}”? This hides it from the marketplace.`,
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("common_delete") || "Delete",
          style: "destructive",
          onPress: () => {
            setBusyId(gig.id);
            void deleteDigitalListing(gig.id, { token })
              .then(() => setRows((prev) => prev.filter((r) => r.id !== gig.id)))
              .catch((e: any) =>
                Alert.alert(t("common_error") || "Error", e?.message || "Delete failed"),
              )
              .finally(() => setBusyId(null));
          },
        },
      ],
    );
  }

  function openMenu(gig: DigitalListing) {
    const status = normalizeStatus(gig.status);
    const viewLabel = t("services_viewGig") || "View";
    const editLabel = t("common_edit") || "Edit";
    const deleteLabel = t("common_delete") || "Delete";
    const suspendLabel = t("services_suspendGig") || "Suspend";
    const publishLabel = t("services_publishGigCta") || "Publish";
    const draftLabel = t("services_moveToDraft") || "Move to draft";
    const cancelLabel = t("common_cancel") || "Cancel";
    const options = [
      viewLabel,
      editLabel,
      deleteLabel,
      status === "published" ? suspendLabel : publishLabel,
      status === "draft" ? null : draftLabel,
      cancelLabel,
    ].filter(Boolean) as string[];

    const run = (label: string) => {
      if (label === viewLabel) {
        router.push(`/services/digital/${gig.id}` as any);
        return;
      }
      if (label === editLabel) {
        router.push(`/services/digital/sell?id=${gig.id}` as any);
        return;
      }
      if (label === deleteLabel) {
        confirmDelete(gig);
        return;
      }
      if (label === suspendLabel) {
        void setStatus(gig, "paused");
        return;
      }
      if (label === publishLabel) {
        void setStatus(gig, "published");
        return;
      }
      if (label === draftLabel) {
        void setStatus(gig, "draft");
      }
    };

    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options,
          cancelButtonIndex: options.length - 1,
        },
        (idx) => {
          if (idx == null || idx < 0 || idx >= options.length - 1) return;
          run(options[idx]!);
        },
      );
      return;
    }

    Alert.alert(gig.title, undefined, [
      ...options.slice(0, -1).map((label) => ({
        text: label,
        onPress: () => run(label),
      })),
      { text: t("common_cancel") || "Cancel", style: "cancel" as const },
    ]);
  }

  if (!token) {
    return (
      <ServicesShell title={t("services_myDigitalGigs") || "My gigs"} scroll={false} hideTabs>
        <View style={styles.gate}>
          <Text style={styles.gateTitle}>{t("services_loginToManageGigs") || "Sign in to manage your gigs"}</Text>
          <Pressable
            style={styles.createBtn}
            onPress={() => router.push("/auth/login" as any)}
            testID="my-gigs-login"
          >
            <Text style={styles.createBtnText}>{t("auth_login") || "Log in"}</Text>
          </Pressable>
        </View>
      </ServicesShell>
    );
  }

  return (
    <ServicesShell title={t("services_myDigitalGigs") || "My gigs"} scroll={false} hideTabs>
      <View style={styles.topBar} testID="my-gigs-screen">
        <Pressable
          style={styles.createBtn}
          onPress={() => router.push("/services/digital/sell" as any)}
          testID="my-gigs-create"
        >
          <Feather name="plus" size={16} color={T.white} />
          <Text style={styles.createBtnText}>{t("services_createGig") || "Create a gig"}</Text>
        </Pressable>
      </View>

      <View style={styles.filtersWrap}>
        <FlatList
          horizontal
          data={filters}
          keyExtractor={(item) => item.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersPad}
          renderItem={({ item }) => {
            const on = filter === item.key;
            return (
              <Pressable
                style={[styles.filterChip, on && styles.filterChipOn]}
                onPress={() => setFilter(item.key)}
                testID={`my-gigs-filter-${item.key}`}
              >
                <Text style={[styles.filterText, on && styles.filterTextOn]}>
                  {item.label} ({item.count})
                </Text>
              </Pressable>
            );
          }}
        />
      </View>

      {loading ? (
        <ActivityIndicator color={T.accent} style={{ marginTop: 28 }} />
      ) : error ? (
        <View style={styles.gate}>
          <Text style={styles.err}>{error}</Text>
          <Pressable style={styles.retry} onPress={() => void load()} testID="my-gigs-retry">
            <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => String(item.id)}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.gridPad}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
              tintColor={T.accent}
            />
          }
          ListEmptyComponent={
            <View style={styles.gate}>
              <Feather name="briefcase" size={28} color={T.muted} />
              <Text style={styles.gateTitle}>
                {t("services_noMyGigsYet") || "No gigs in this filter yet."}
              </Text>
              <Pressable
                style={styles.createBtn}
                onPress={() => router.push("/services/digital/sell" as any)}
              >
                <Feather name="plus" size={16} color={T.white} />
                <Text style={styles.createBtnText}>{t("services_createGig") || "Create a gig"}</Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.cardSlot}>
              <GigCard
                gig={item}
                onOpen={() => router.push(`/services/digital/${item.id}` as any)}
                onMenu={() => openMenu(item)}
                onEdit={() => router.push(`/services/digital/sell?id=${item.id}` as any)}
                onDelete={() => confirmDelete(item)}
              />
              {busyId === item.id ? (
                <View style={styles.busyOverlay}>
                  <ActivityIndicator color={T.white} />
                </View>
              ) : null}
            </View>
          )}
        />
      )}
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 10,
  },
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.green,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  createBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  filtersWrap: { marginBottom: 8 },
  filtersPad: { gap: 8, paddingRight: 8 },
  filterChip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  filterChipOn: { backgroundColor: T.green, borderColor: T.green },
  filterText: { fontSize: 13, fontWeight: "700", color: T.muted },
  filterTextOn: { color: T.white },
  gridPad: { paddingBottom: 40, paddingTop: 4 },
  gridRow: { gap: 12, marginBottom: 12 },
  cardSlot: { flex: 1, position: "relative" },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15,28,20,0.35)",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  gate: { alignItems: "center", padding: 28, gap: 12 },
  gateTitle: { textAlign: "center", color: T.muted, fontSize: 14, fontWeight: "600" },
  err: { color: "#b91c1c", textAlign: "center", fontSize: 13 },
  retry: {
    backgroundColor: T.green,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: T.white, fontWeight: "800" },
});
