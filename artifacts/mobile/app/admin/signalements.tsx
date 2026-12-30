import { Alert } from "@/lib/actionAlert";
import { useAdminDialogs } from "@/components/admin/AdminDialogs";
import { useScreenText } from "@/hooks/useScreenText";
import { boostStatus, canBeDecided } from "@/lib/adminRows";
import { reasonReady } from "@/lib/adminReason";
import { controlLabel } from "@/lib/controlDesign";
import { useControlUI } from "@/components/admin/ControlUI";
import { Person } from "@/components/admin/AdminPreview";
import { useAdminControl } from "@/context/AdminControlContext";
import { useMusicEnabled } from "@/lib/musicFeature";
/**
 * Moderator Signalements — mockup parity (Annonces / Vidéos / Avis).
 * Approuver · Refuser · Transférer. No wallet / payment tooling.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter, useLocalSearchParams } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { adminPathAllowed } from "@/lib/adminModules";
import { SearchField } from "@/components/admin/ControlUI";
import { FlexaControlShell } from "@/components/admin/FlexaControlShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { apiRequest } from "@/lib/request";
import { adminPromoMediaSource } from "@/lib/mediaUrl";
import { AdminPromoVideoPlayer, AdminPromoVideoThumbRow } from "@/components/admin/AdminPromoVideoPlayer";

type TabKey = "annonces" | "videos" | "avis";

type SignalItem = {
  id: number;
  kind: "listing" | "report" | "boost" | "media";
  videoUrl?: string | null;
  title: string;
  reason?: string;
  status?: string;
  thumbnail?: string | null;
  images?: string[];
  targetType?: string;
  targetId?: number;
  hasVideo?: boolean;
  createdAt?: string;
  country?: string | null;
  personName?: string | null;
  personAvatar?: string | null;
};

const GREEN = "#004d30";
const GREEN_SOFT = "#E8F5EE";
const AMBER = "#D97706";
const DANGER = "#E11D48";

function tx(t: (k: string) => string, key: string, fallback: string) {
  const v = t(key);
  return !v || v === key ? fallback : v;
}

export default function AdminSignalementsScreen(){
  const {me,effectiveCountry,role}=useAdminControl();
  return <ReportInbox key={JSON.stringify([me?.id,effectiveCountry,role])}/>;
}
function ReportInbox() {
  const styles=useStyles();
  const palette=useControlUI();
  const { t, lang } = useLanguage();
  const { confirm } = useAdminDialogs();
  const tr = useScreenText();
  const { token } = useAuth();
  const router = useRouter();
  const [query,setQuery]=useState("");
  const {isAdmin,isModerator,phase,role,can,effectiveCountry}=useAdminControl();
  const allowed=adminPathAllowed("/admin/signalements",role,can);
  const musicOn = useMusicEnabled();
  const { section } = useLocalSearchParams<{section?: string}>();
  const tab: TabKey = section === "videos" || section === "avis" ? section : "annonces";
  const [items, setItems] = useState<SignalItem[]>([]);
  const [selected, setSelected] = useState<SignalItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refuseNote, setRefuseNote] = useState("");
  const [watching, setWatching] = useState<SignalItem | null>(null);

  const load = useCallback(async () => {
    if (!token || !allowed || phase !== "allowed" || (!isAdmin && !isModerator)) return;
    setError(null);
    try {
      const country=effectiveCountry?"&country="+encodeURIComponent(effectiveCountry):"";
      const [modRes, reportsRes, boostsRes, mediaRes] = await Promise.all([
        apiRequest<any>("/admin/moderation?status=pending&limit=40"+country, { token }).catch(() =>
          country?Promise.reject(new Error("Queue unavailable")):apiRequest<any>("/admin/moderation", { token }),
        ),
        apiRequest<any>("/admin/reports", { token }),
        isAdmin ? apiRequest<any>("/admin/boosts?status=pending_review&limit=40"+country, { token }) : null,
        apiRequest<any>("/admin/media-reviews?queue=needs_review&scope=boost_video", { token }).catch(() => null),
      ]);

      const listingsRaw = Array.isArray(modRes) ? modRes : modRes?.items ?? [];
      const listings: SignalItem[] = listingsRaw.map((row: any) => ({
        id: Number(row.id),
        kind: "listing" as const,
        title: String(row.title || `Listing #${row.id}`),
        reason:
          Array.isArray(row.moderationFlags) && row.moderationFlags.length
            ? String(row.moderationFlags[0])
            : String(row.moderationReason || row.aiReason || ""),
        status: String(row.moderationStatus || "pending"),
        thumbnail: row.thumbnail || row.images?.[0] || null,
        images: Array.isArray(row.images) ? row.images : [],
        hasVideo: !!row.hasVideo,
        videoUrl: row.videoUrl ?? null,
        createdAt: row.createdAt,
        country: row.country ?? null,
        personName: row.sellerName ?? null,
        personAvatar: row.sellerAvatar ?? null,
      }));

      const reportsRaw = Array.isArray(reportsRes) ? reportsRes : reportsRes?.reports ?? [];
      const openReports = reportsRaw.filter((r: any) => {
        // The server only accepts a decision on a pending report.
        return canBeDecided(r);
      });
      const reports: SignalItem[] = openReports.map((r: any) => ({
        id: Number(r.id),
        kind: "report" as const,
        title:
          r.targetName ? String(r.targetName) : r.targetType === "listing"
            ? `${controlLabel(lang, "target_listing")} #${r.targetId}`
            : `${controlLabel(lang, "target_" + r.targetType, r.targetType || "—")} #${r.targetId}`,
        reason: String(r.reason || ""),
        status: String(r.status || "pending"),
        targetType: String(r.targetType || ""),
        targetId: Number(r.targetId || 0),
        thumbnail: r.targetImage ?? null,
        personName: r.reporterName ?? null,
        personAvatar: r.reporterAvatar ?? null,
        createdAt: r.createdAt,
      }));

      const boostRows = Array.isArray(boostsRes)
        ? boostsRes
        : boostsRes?.boosts ?? boostsRes?.items ?? [];
      const boosts: SignalItem[] = (boostRows as any[]).map((b) => ({
        id: Number(b.id),
        kind: "boost" as const,
        title: String(b.title || b.listingTitle || `Boost #${b.id}`),
        reason: String(b.rejectionReason || controlLabel(lang, "pending_review")),
        status: boostStatus(b),
        thumbnail: b.posterUrl || b.thumbnail || b.listingImage || null,
        personName: b.sellerName ?? null,
        personAvatar: b.sellerAvatar ?? null,
        videoUrl: b.boostVideoUrl ?? null,
        hasVideo: !!(b.hasVideo || b.boostVideoUrl || b.videoUrl),
        createdAt: b.createdAt,
      }));

      const media: SignalItem[] = (Array.isArray(mediaRes?.reviews) ? mediaRes.reviews : [])
        .filter((m: any) => !effectiveCountry || m.country === effectiveCountry)
        .map((m: any) => ({
          id: Number(m.id),
          kind: "media" as const,
          title: String(m.title || `Video #${m.id}`),
          reason: String(m.formalReason || ""),
          status: String(m.status || "pending"),
          thumbnail: m.posterUrl ?? null,
          videoUrl: m.previewUrl ?? null,
          hasVideo: true,
          createdAt: m.createdAt,
          country: m.country ?? null,
          personName: m.ownerName ?? null,
          personAvatar: m.ownerAvatar ?? null,
        }));
      const merged = [...listings, ...reports, ...boosts, ...media];
      setItems(merged);
      setSelected((prev) => {
        if (!prev) return merged[0] ?? null;
        return merged.find((m) => m.kind === prev.kind && m.id === prev.id) ?? merged[0] ?? null;
      });
    } catch (e: any) {
      setError(e?.message || tx(t, "admin_mod_loadError", "Could not load moderation queue"));
      setItems([]);
      setSelected(null);
    }
  }, [token,t,lang,isAdmin,isModerator,phase,allowed,effectiveCountry]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  const inTab = useMemo(() => {
    if (tab === "annonces") {
      return items.filter(
        (i) =>
          (i.kind === "listing" && !i.hasVideo) ||
          (i.kind === "report" && (i.targetType === "listing" || i.targetType === "user")),
      );
    }
    if (tab === "videos") {
      return items.filter(
        (i) =>
          (i.kind === "listing" && i.hasVideo) ||
          i.kind === "boost" ||
          i.kind === "media" ||
          (musicOn && i.kind === "report" && i.targetType === "music_track"),
      );
    }
    // avis = comments / reviews
    return items.filter(
      (i) =>
        i.kind === "report" &&
        (musicOn ? ["comment", "music_comment", "listing_comment"] : ["comment", "listing_comment"]).includes(String(i.targetType || "")),
    );
  }, [items, tab, musicOn]);

  const filtered=useMemo(()=>inTab.filter(item=>[item.title,item.reason,item.id].join(" ").toLowerCase().includes(query.toLowerCase().trim())),[inTab,query]);
  const active = useMemo(() => {
    if (selected && filtered.some((f) => f.kind === selected.kind && f.id === selected.id)) {
      return filtered.find(f=>f.kind===selected.kind && f.id===selected.id)!;
    }
    return filtered[0] ?? null;
  }, [filtered, selected]);

  async function runApprove() {
    if (!token || !active) return;
    setBusy(true);
    try {
      if (active.kind === "listing") {
        await apiRequest(`/admin/moderation/${active.id}/approve`, { token, method: "POST" });
      } else if (active.kind === "boost") {
        await apiRequest(`/admin/boosts/${active.id}/approve`, { token, method: "POST" });
      } else if (active.kind === "media") {
        await apiRequest(`/admin/media-reviews/${active.id}/decide`, { token, method: "POST", body: { decision: "approved" } });
      } else {
        await apiRequest(`/admin/reports/${active.id}/decision`, {
          token,
          method: "POST",
          body: {
            decision: "resolve",
            resolution: tx(t, "admin_signal_resolveNote", "Reviewed and approved by moderator"),
            reason: tx(t, "admin_signal_resolveNote", "Reviewed and approved by moderator"),
          },
        });
      }
      await load();
    } catch (e: any) {
      Alert.alert(tx(t, "common_error", "Error"), e?.message || tr("Action failed"));
    } finally {
      setBusy(false);
    }
  }

  async function runRefuse() {
    if (!token || !active) return;
    const note = refuseNote.trim();
    if (!reasonReady(note)) return;
    setBusy(true);
    try {
      if (active.kind === "listing") {
        await apiRequest(`/admin/moderation/${active.id}/reject`, {
          token,
          method: "POST",
          body: { reason: note },
        });
      } else if (active.kind === "media") {
        await apiRequest(`/admin/media-reviews/${active.id}/decide`, { token, method: "POST", body: { decision: "rejected", reason: note } });
      } else if (active.kind === "boost") {
        await apiRequest(`/admin/boosts/${active.id}/reject`, {
          token,
          method: "POST",
          body: { reason: note },
        });
      } else {
        await apiRequest(`/admin/reports/${active.id}/decision`, {
          token,
          method: "POST",
          body: { decision: "dismiss", resolution: note, reason: note },
        });
      }
      setRefuseNote("");
      await load();
    } catch (e: any) {
      Alert.alert(tx(t, "common_error", "Error"), e?.message || tr("Action failed"));
    } finally {
      setBusy(false);
    }
  }

  async function runTransfer() {
    if (!token || !active) return;
    Alert.alert(
      tx(t, "admin_signal_transferTitle", "Transfer"),
      tx(
        t,
        "admin_signal_transferBody",
        "Send this case to a senior admin for review?",
      ),
      [
        { text: tx(t, "common_cancel", "Cancel"), style: "cancel" },
        {
          text: tx(t, "admin_signal_transfer", "Transfer"),
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                if (active.kind === "boost" || active.kind === "media") {
                  Alert.alert(
                    tx(t, "common_error", "Error"),
                    tx(
                      t,
                      "admin_signal_transferBoostOnly",
                      "Transfer boost cases from the web Control Center.",
                    ),
                  );
                  return;
                }
                const targetType = active.kind === "report" ? "report" : "listing";
                const targetId = active.id;
                await apiRequest("/admin/appeals", {
                  token,
                  method: "POST",
                  body: {
                    targetType,
                    targetId,
                    reason: tx(
                      t,
                      "admin_signal_transferReason",
                      "Transferred from Signalements for senior review",
                    ),
                  },
                });
                Alert.alert(
                  tx(t, "admin_signal_transferred", "Transferred"),
                  tx(
                    t,
                    "admin_signal_transferredBody",
                    "A senior admin will review this case.",
                  ),
                );
                await load();
              } catch (e: any) {
                Alert.alert(tx(t, "common_error", "Error"), e?.message || tr("Action failed"));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  }

  const tabs: { id: TabKey; label: string }[] = [
    { id: "annonces", label: tx(t, "admin_signal_tabListings", "Annonces") },
    { id: "videos", label: tx(t, "admin_signal_tabVideos", "Vidéos") },
    { id: "avis", label: tx(t, "admin_signal_tabReviews", "Avis") },
  ];

  const heroUri = active?.thumbnail || active?.images?.[0] || null;
  const hero = adminPromoMediaSource(heroUri, token);
  const warning =
    active?.reason?.trim() ||
    tx(t, "admin_signal_defaultWarning", "Signalement en attente de revue");

  if (phase === "allowed" && (!allowed || (!isAdmin && !isModerator))) {
    return (
      <FlexaControlShell activeTab="more">
        <View style={{ padding: 20, gap: 8 }}>
          <Text style={{ fontSize: 20, fontWeight: "900", color: "#0F172A" }}>{tr("Access denied")}</Text>
          <Text style={{ color: "#475569", lineHeight: 20 }}>{tr("Admin or moderator role required.")}</Text>
        </View>
      </FlexaControlShell>
    );
  }

  return (
    <FlexaControlShell activeTab="more">
      <View style={styles.root} testID="admin-signalements">
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{tx(t, "admin_reports_title", "Signalements")}</Text>
            <Text style={styles.subtitle}>
              {tx(t, "admin_reports_subtitle", "File de modération communautaire")}
            </Text>
          </View>
        </View>

        <View style={{paddingHorizontal:16}}><SearchField value={query} onChange={v=>{setQuery(v);setRefuseNote("");}} placeholder={tr("Search")}/></View>
        <View style={styles.tabs}>
          {tabs.map((tabDef) => {
            const on = tab === tabDef.id;
            const count = items.filter((i) => {
              if (tabDef.id === "annonces")
                return (
                  (i.kind === "listing" && !i.hasVideo) ||
                  (i.kind === "report" &&
                    (i.targetType === "listing" || i.targetType === "user"))
                );
              if (tabDef.id === "videos")
                return (
                  (i.kind === "listing" && i.hasVideo) ||
                  i.kind === "boost" ||
                  i.kind === "media" ||
                  (musicOn && i.kind === "report" && i.targetType === "music_track")
                );
              return (
                i.kind === "report" &&
                ["comment", "music_comment", "listing_comment"].includes(
                  String(i.targetType || ""),
                )
              );
            }).length;
            return (
              <Pressable
                key={tabDef.id}
                testID={`admin-signal-tab-${tabDef.id}`}
                onPress={() => {
                  router.setParams({section: tabDef.id});
                  setSelected(null);
                  setRefuseNote("");
                }}
                style={[styles.tab, on && styles.tabOn]}
              >
                <Text style={[styles.tabText, on && styles.tabTextOn]}>
                  {tabDef.label}
                  {count ? ` (${count})` : ""}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={GREEN} />
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scroll}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void load().finally(() => setRefreshing(false));
                }}
                tintColor={GREEN}
              />
            }
          >
            {filtered.length === 0 ? (
              <Text style={styles.empty}>
                {tx(t, "admin_signal_empty", "Aucun signalement dans cet onglet.")}
              </Text>
            ) : (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.listRow}
                >
                  {filtered.map((item) => {
                    const on =
                      active?.kind === item.kind && active?.id === item.id;
                    return (
                      <Pressable
                        key={`${item.kind}-${item.id}`}
                        testID={`admin-signal-item-${item.kind}-${item.id}`}
                        onPress={() => {
                          setSelected(item);
                          setRefuseNote("");
                        }}
                        style={[styles.chip, on && styles.chipOn]}
                      >
                        {adminPromoMediaSource(item.thumbnail, token) ? (
                          <Image source={adminPromoMediaSource(item.thumbnail, token)} style={{ width: 24, height: 24, borderRadius: 6 }} contentFit="cover" />
                        ) : (
                        <Feather
                          name="flag"
                          size={12}
                          color={on ? "#fff" : AMBER}
                        />
                        )}
                        <Text
                          numberOfLines={1}
                          style={[styles.chipText, on && styles.chipTextOn]}
                        >
                          {item.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {active ? (
                  <View style={styles.card} testID="admin-signal-detail">
                    {adminPromoMediaSource(active.videoUrl, token, "video") ? (
                      <AdminPromoVideoThumbRow
                        boostId={active.id}
                        hasVideo
                        videoUrl={active.videoUrl}
                        posterUrl={heroUri}
                        onWatch={() => setWatching(active)}
                      />
                    ) : hero && heroUri ? (
                      <Image
                        source={hero}
                        style={styles.hero}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={[styles.hero, styles.heroEmpty]}>
                        <Feather name="image" size={36} color="#94A3B8" />
                      </View>
                    )}
                    <Text style={styles.cardTitle}>{active.title}</Text>
                    <Person name={active.personName} avatar={active.personAvatar} />
                    <View style={styles.warnRow}>
                      <Feather name="alert-triangle" size={16} color={AMBER} />
                      <Text style={styles.warnText}>{warning}</Text>
                    </View>
                    {active.country ? (
                      <Text style={styles.meta}>{active.country}</Text>
                    ) : null}

                    <TextInput
                      value={refuseNote}
                      onChangeText={setRefuseNote}
                      placeholder={tr("Reason, required to refuse")}
                      placeholderTextColor="#94A3B8"
                      style={styles.note}
                      multiline
                      testID="admin-signal-refuse-note"
                    />

                    <View style={styles.actionsRow}>
                      <Pressable
                        testID="admin-signal-approve"
                        style={[styles.btn, styles.btnApprove, busy && { opacity: 0.6 }]}
                        disabled={busy}
                        onPress={() => confirm(tr("{0} · {1}?", tx(t, "admin_signal_approve", "Approve"), active.title), () => void runApprove())}
                      >
                        {busy ? (
                          <ActivityIndicator color="#fff" />
                        ) : (
                          <Text style={styles.btnText}>
                            {tx(t, "admin_signal_approve", "Approuver")}
                          </Text>
                        )}
                      </Pressable>
                      <Pressable
                        testID="admin-signal-refuse"
                        style={[styles.btn, styles.btnRefuse, (busy || !reasonReady(refuseNote)) && { opacity: 0.5 }]}
                        disabled={busy || !reasonReady(refuseNote)}
                        onPress={() => confirm(tr("{0} · {1}?", tx(t, "admin_signal_refuse", "Refuse"), active.title), () => void runRefuse())}
                      >
                        <Text style={[styles.btnText,{color:palette.danger}]}>
                          {tx(t, "admin_signal_refuse", "Refuser")}
                        </Text>
                      </Pressable>
                    </View>
                    {(active.kind === "listing" || active.kind === "report") && <Pressable
                      testID="admin-signal-transfer"
                      style={[styles.btnTransfer, busy && { opacity: 0.6 }]}
                      disabled={busy}
                      onPress={() => void runTransfer()}
                    >
                      <Text style={styles.btnTransferText}>
                        {tx(t, "admin_signal_transfer", "Transférer")}
                      </Text>
                    </Pressable>}
                  </View>
                ) : null}
              </>
            )}
            {error ? <Text style={styles.err}>{error}</Text> : null}
          </ScrollView>
        )}
      </View>
      {watching && (
        <AdminPromoVideoPlayer
          boostId={watching.id}
          direct={watching.kind !== "boost"}
          visible
          title={watching.title}
          initialPlayUrl={watching.videoUrl}
          posterUrl={watching.thumbnail}
          onClose={() => setWatching(null)}
        />
      )}
    </FlexaControlShell>
  );
}

function useStyles(){
  const ui=useControlUI();
  return React.useMemo(()=>StyleSheet.create({
  root: { flex: 1,width:"100%",maxWidth:820,alignSelf:"center", backgroundColor: ui.bg },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: GREEN_SOFT,
  },
  title: { fontSize: 25, fontWeight: "800", color: ui.text },
  subtitle: { fontSize: 12, color: ui.muted, marginTop: 2, fontWeight: "600" },
  tabs: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  tab:{flex:1,minHeight:46,alignItems:"center",justifyContent:"center",borderBottomWidth:2,borderColor:ui.border},
  tabOn:{borderColor:ui.green},
  tabText:{fontSize:14,fontWeight:"600",textAlign:"center",color:ui.muted},
  tabTextOn:{fontWeight:"800",color:ui.green},
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 16, paddingBottom: 40, gap: 12 },
  empty: { textAlign: "center", color: ui.muted, marginTop: 40, fontWeight: "600" },
  listRow: { gap: 8, paddingBottom: 4 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight:44,maxWidth: 200,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#FFF7ED",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FDBA74",
  },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12, fontWeight: "700", color: "#9A3412", maxWidth: 160 },
  chipTextOn: { color: "#fff" },
  card: {
    backgroundColor: ui.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
    gap: 10,
  },
  hero: {
    width: "100%",
    aspectRatio:1.42,
    borderRadius: 14,
    backgroundColor: ui.border,
  },
  heroEmpty: { alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 18, fontWeight: "800", color: ui.text },
  warnRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFBEB",
    borderRadius: 10,
    padding: 10,
  },
  warnText: { flex: 1, fontSize: 13, fontWeight: "700", color: "#92400E" },
  meta: { fontSize: 12, color: ui.muted, fontWeight: "600" },
  note: {
    minHeight: 64,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
    backgroundColor: ui.bg,
    padding: 12,
    color: ui.text,
    textAlignVertical: "top",
  },
  actionsRow: { flexDirection: "row", gap: 10 },
  btn: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnApprove: { backgroundColor: GREEN },
  btnRefuse: { backgroundColor:ui.card,borderWidth:1,borderColor:ui.danger },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  btnTransfer: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: GREEN,
    backgroundColor: ui.card,
  },
  btnTransferText: { color: ui.green, fontWeight: "800", fontSize: 14 },
  err: { color: DANGER, fontWeight: "700", marginTop: 8 },
}),[ui.isDark]);
}
