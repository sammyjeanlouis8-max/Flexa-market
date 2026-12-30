/**
 * Jobs (Djòb) — native board with browse / mine / applications parity.
 * GET /api/jobs, /api/jobs/me, /api/jobs/my-applications
 * POST /api/jobs/:id/apply
 */
import { Feather } from "@expo/vector-icons";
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
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { blockUser, reportContent } from "@/lib/engagementApi";
import { apiRequest, formatWhen, money } from "@/lib/request";
import { CATALOG_LIST_VIRTUALIZATION } from "@/lib/listVirtualization";
import { useScreenText } from "@/hooks/useScreenText";

type Job = {
  id: number;
  title: string;
  description?: string;
  location?: string | null;
  city?: string | null;
  country?: string | null;
  budget?: number | null;
  budgetUsd?: number | null;
  payAmount?: number | null;
  salaryMax?: number | null;
  category?: string | null;
  jobType?: string | null;
  status?: string;
  posterId?: number | null;
  claimedById?: number | null;
  posterName?: string | null;
  posterVerified?: boolean;
  applicationCount?: number;
  createdAt?: string;
  paid?: boolean;
};

type Tab = "browse" | "mine" | "applications";

type MyApplication = {
  id: number;
  job_id: number;
  job_title?: string;
  status: string;
  created_at?: string;
};

function jobPay(job: Job): number | null {
  const n = job.budget ?? job.budgetUsd ?? job.payAmount;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function jobPlace(job: Job): string {
  return [job.location || job.city, job.country].filter(Boolean).join(", ") || "Kote TBD";
}

export default function JobsScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { token, user, isLoading: authLoading } = useAuth();
  const [tab, setTab] = useState<Tab>("browse");
  const [browse, setBrowse] = useState<Job[] | null>(null);
  const [mine, setMine] = useState<Job[] | null>(null);
  const [applications, setApplications] = useState<MyApplication[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [applying, setApplying] = useState<Job | null>(null);
  const [coverLetter, setCoverLetter] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState("");
  const [identity, setIdentity] = useState<{
    canApply?: boolean;
    phoneVerified?: boolean;
    kycApproved?: boolean;
    kycStatus?: string;
    adminBypass?: boolean;
  } | null>(null);

  const isHaiti =
    !user ||
    String(user.country || "")
      .trim()
      .toLowerCase() === "haiti" ||
    Boolean(user.isSuperAdmin) ||
    Boolean(user.isAdmin);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const [b, m, apps, status] = await Promise.all([
          apiRequest<Job[]>("/jobs", { token }).catch(() => []),
          apiRequest<Job[]>("/jobs/me", { token }).catch(() => []),
          apiRequest<MyApplication[]>("/jobs/my-applications", { token }).catch(() => []),
          apiRequest<any>("/jobs/employer-status", { token }).catch(() => null),
        ]);
        setBrowse(Array.isArray(b) ? b : []);
        setMine(Array.isArray(m) ? m : []);
        setApplications(Array.isArray(apps) ? apps : []);
        setIdentity(status && typeof status === "object" ? status : null);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Pa ka chaje djòb yo"));
        setBrowse((p) => p ?? []);
        setMine((p) => p ?? []);
        setApplications((p) => p ?? []);
      } finally {
        setRefreshing(false);
      }
    },
    [token],
  );

  const requireIdentity = () => {
    if (identity?.adminBypass || identity?.canApply) return true;
    Alert.alert(
      tr("Konfime idantite"),
      tr("Ou dwe verifye telefòn ou epi fini KYC (ID + selfie) anvan ou aplike oswa asepte yon djòb."),
      [
        { text: tr("Anile"), style: "cancel" },
        { text: tr("Ale nan KYC"), onPress: () => router.push("/kyc") },
      ],
    );
    return false;
  };

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load();
    }, [authLoading, token, router, load]),
  );

  const myAppMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const a of applications ?? []) map.set(a.job_id, a.status);
    return map;
  }, [applications]);

  const listData = useMemo(() => {
    const raw = tab === "browse" ? browse ?? [] : tab === "mine" ? mine ?? [] : [];
    const q = query.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((j) => {
      const hay = `${j.title} ${j.description || ""} ${j.category || ""} ${jobPlace(j)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [tab, browse, mine, query]);

  const submitApply = async () => {
    if (!token || !applying) return;
    if (!requireIdentity()) return;
    setSubmitting(true);
    try {
      await apiRequest(`/jobs/${applying.id}/apply`, {
        token,
        method: "POST",
        body: {
          coverLetter: coverLetter.trim() || undefined,
          whatsapp: whatsapp.trim() || undefined,
        },
      });
      Alert.alert(tr("Aplikasyon voye"), tr("Anplwayè a ap wè aplikasyon ou."));
      setApplying(null);
      setCoverLetter("");
      setWhatsapp("");
      await load();
      setTab("applications");
    } catch (e: any) {
      if (e?.body?.code === "JOBS_IDENTITY_REQUIRED" || /KYC|idantite|identity/i.test(String(e?.message || ""))) {
        Alert.alert(tr("Konfime idantite"), e?.message || tr("Verifye telefòn + KYC anvan."), [
          { text: tr("Anile"), style: "cancel" },
          { text: tr("Ale nan KYC"), onPress: () => router.push("/kyc") },
        ]);
      } else {
        Alert.alert(tr("Pa ka aplike"), e instanceof Error ? e.message : tr("Eseye ankò"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!authLoading && token && !isHaiti) {
    return (
      <View style={styles.root}>
        <AppHeader title={tr("Djòb")} showBack />
        <View style={styles.center}>
          <Feather name="briefcase" size={36} color="#94A3B8" />
          <Text style={styles.empty}>{tr("Djòb disponib ann Ayiti sèlman")}</Text>
          <Text style={styles.sub}>{tr("Nou ap elaji pi vit. Mèsi pou pasyans ou.")}</Text>
        </View>
      </View>
    );
  }

  const loading =
    (tab === "browse" && browse === null) ||
    (tab === "mine" && mine === null) ||
    (tab === "applications" && applications === null);

  const openPostJob = () => {
    if (!requireIdentity()) return;
    Alert.alert(
      tr("Poste yon djòb"),
      tr("Soti sou Flexa Market (web) pou pibliye yon djòb ak detay konplè, oswa verifye ou kòm anplwayè nan KYC."),
      [
        { text: tr("Ale nan KYC"), onPress: () => router.push("/kyc") },
        { text: tr("OK"), style: "cancel" },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <AppHeader title={tr("Djòb")} showBack />

      <View style={styles.hero}>
        <View style={styles.heroDecorA} />
        <View style={styles.heroDecorB} />
        <Text style={styles.heroEyebrow}>{tr("JOBS · DJÒB")}</Text>
        <Text style={styles.heroTitle}>{tr("Jwenn bon djòb,")}{"\n"}{tr("lavi ou chanje!")}</Text>
        <Text style={styles.heroSub}>{tr("Achte, vann, epi jwenn travay an sekirite sou Flexa Market.")}</Text>
        <View style={styles.heroActions}>
          <Pressable style={styles.heroCtaPrimary} onPress={openPostJob}>
            <View style={styles.heroCtaIcon}>
              <Feather name="plus" size={18} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroCtaTitle}>{tr("Poste Djòb")}</Text>
              <Text style={styles.heroCtaMeta}>{tr("Pibliye yon travay")}</Text>
            </View>
            <Feather name="chevron-right" size={16} color="rgba(255,255,255,0.85)" />
          </Pressable>
          <Pressable style={styles.heroCtaSecondary} onPress={() => setTab("browse")}>
            <View style={[styles.heroCtaIcon, { backgroundColor: colors.flexaGreen }]}>
              <Feather name="user" size={18} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroCtaTitle}>{tr("Aplike")}</Text>
              <Text style={styles.heroCtaMeta}>{tr("Jwenn travay")}</Text>
            </View>
            <Feather name="chevron-right" size={16} color="rgba(255,255,255,0.85)" />
          </Pressable>
        </View>
      </View>

      <View style={styles.featureRow}>
        {(
          [
            { icon: "shield" as const, label: tr("Sekirite"), color: colors.flexaGreen },
            { icon: "zap" as const, label: tr("Rapid"), color: colors.flexaOrange },
            { icon: "map-pin" as const, label: tr("Toupre"), color: "#0EA5E9" },
            { icon: "check-circle" as const, label: tr("Verifye"), color: "#059669" },
          ] as const
        ).map((f) => (
          <View key={f.label} style={styles.featureItem}>
            <View style={[styles.featureIcon, { backgroundColor: `${f.color}18`, borderColor: `${f.color}30` }]}>
              <Feather name={f.icon} size={18} color={f.color} />
            </View>
            <Text style={styles.featureLabel}>{f.label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.tabs}>
        {(
          [
            { id: "browse" as const, label: tr("Disponib") },
            { id: "mine" as const, label: tr("Pa m") },
            { id: "applications" as const, label: tr("Aplikasyon") },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.id}
            style={[styles.tab, tab === t.id && styles.tabActive]}
            onPress={() => setTab(t.id)}
          >
            <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {identity && !identity.adminBypass && !identity.canApply ? (
        <View style={styles.identityBanner}>
          <Feather name="shield" size={16} color={colors.flexaGreen} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.identityText}>
              {tr("Konfime idantite (telefòn + KYC) obligatwa pou poste ak aplike.")}
              {!identity.phoneVerified ? ` ${tr("Telefòn poko verifye.")}` : ""}
              {!identity.kycApproved ? ` KYC: ${identity.kycStatus || "not_submitted"}.` : ""}
              {!identity.phoneVerified
                ? ` ${tr("Si ou pa resevwa SMS, konfime telefòn lan pa email.")}`
                : ""}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {!identity.phoneVerified ? (
                <Pressable
                  style={styles.identityBtn}
                  onPress={() => router.push("/edit-profile?verifyPhone=1")}
                >
                  <Text style={styles.identityBtnText}>{tr("Konfime pa email")}</Text>
                </Pressable>
              ) : null}
              <Pressable style={[styles.identityBtn, styles.identityBtnAlt]} onPress={() => router.push("/kyc")}>
                <Text style={[styles.identityBtnText, { color: colors.flexaGreen }]}>{tr("Ale nan KYC")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {tab !== "applications" ? (
        <View style={styles.searchWrap}>
          <Feather name="search" size={16} color="#94A3B8" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={tr("Chèche djòb, kategori, kote…")}
            placeholderTextColor="#94A3B8"
            style={styles.search}
          />
        </View>
      ) : null}

      {loading && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : tab === "applications" ? (
        <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
          data={applications ?? []}
          keyExtractor={(a) => String(a.id)}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={colors.flexaGreen} />
          }
          contentContainerStyle={!(applications && applications.length) ? styles.emptyPad : { padding: 16 }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Feather name="file-text" size={36} color="#94A3B8" />
              <Text style={styles.empty}>{tr("Pa gen aplikasyon toujou")}</Text>
              <Text style={styles.sub}>{tr("Aplike sou yon djòb nan tab Disponib.")}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.title}>{item.job_title || tr("Djòb #{0}", item.job_id)}</Text>
              <Text style={styles.metaText}>{tr("Estati:")} {item.status}</Text>
              <Text style={styles.when}>{formatWhen(item.created_at)}</Text>
            </View>
          )}
        />
      ) : (
        <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
          data={listData}
          keyExtractor={(j) => String(j.id)}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={colors.flexaGreen} />
          }
          contentContainerStyle={!listData.length ? styles.emptyPad : { padding: 16 }}
          ListHeaderComponent={
            error ? (
              <View style={styles.banner}>
                <Text style={styles.bannerText}>{error}</Text>
              </View>
            ) : (
              <Text style={styles.intro}>
                {tab === "browse"
                  ? tr("Djòb ouvè toupre ou. Aplike dirèkteman sou board la.")
                  : tr("Djòb ou poste oswa ou pran.")}
              </Text>
            )
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Feather name="briefcase" size={36} color="#94A3B8" />
              <Text style={styles.empty}>
                {tab === "browse" ? tr("Pa gen djòb ouvè kounye a") : tr("Ou poko gen djòb")}
              </Text>
              <Text style={styles.sub}>{tr("Rale pou rafrechi oswa tounen pita.")}</Text>
            </View>
          }
          renderItem={({ item }) => {
            const pay = jobPay(item);
            const myId = user?.id ?? null;
            const isMyPosting = myId != null && item.posterId === myId;
            const isMyClaim = myId != null && item.claimedById === myId;
            const already = myAppMap.get(item.id);
            const canApply = tab === "browse" && item.status === "open" && !isMyPosting && !isMyClaim && !already;
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.title}>{item.title}</Text>
                  {item.posterVerified ? <Feather name="check-circle" size={16} color={colors.flexaGreen} /> : null}
                </View>
                {item.category ? <Text style={styles.chip}>{item.category}</Text> : null}
                {item.description ? (
                  <Text style={styles.desc} numberOfLines={3}>
                    {item.description}
                  </Text>
                ) : null}
                <View style={styles.meta}>
                  <Text style={styles.metaText}>{tr(jobPlace(item))}</Text>
                  {pay != null ? <Text style={styles.pay}>{money(pay)}</Text> : null}
                </View>
                <Text style={styles.when}>
                  {item.posterName ? `${item.posterName} · ` : ""}
                  {formatWhen(item.createdAt)}
                </Text>
                {already ? (
                  <Text style={styles.statusNote}>{tr("Aplikasyon:")} {already}</Text>
                ) : null}
                {tab === "browse" ? (
                  <Pressable
                    testID="auto-jobs-3a9fd2f4"
                    style={[styles.btn, !canApply && styles.btnDisabled]}
                    onPress={() => {
                      if (!canApply) return;
                      if (!requireIdentity()) return;
                      setApplying(item);
                    }}
                    disabled={!canApply}
                  >
                    <Text style={styles.btnText}>
                      {canApply ? tr("Aplike") : isMyPosting ? tr("Se djòb ou") : already ? tr("Deja aplike") : tr("Pa disponib")}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.statusNote}>
                    {tr("Estati:")} {item.status}
                    {typeof item.applicationCount === "number" ? ` · ${tr("{0} kandida", item.applicationCount)}` : ""}
                  </Text>
                )}
                {tab === "browse" && !isMyPosting && item.posterId ? (
                  <View style={styles.safetyRow}>
                    <Pressable
                      testID={`jobs-report-${item.id}`}
                      style={styles.safetyBtn}
                      onPress={() => {
                        if (!token) {
                          router.push("/auth/login");
                          return;
                        }
                        Alert.alert(tr("Rapòte djòb"), tr("Rapòte anons sa a bay moderasyon Flexa?"), [
                          { text: tr("Anile"), style: "cancel" },
                          {
                            text: tr("Rapòte"),
                            style: "destructive",
                            onPress: () =>
                              void reportContent(
                                {
                                  targetType: "user",
                                  targetId: Number(item.posterId),
                                  reason: "Inappropriate or abusive job posting",
                                },
                                token,
                              )
                                .then(() => Alert.alert(tr("Rapòte"), tr("Mèsi — ekip la ap verifye.")))
                                .catch((e: unknown) =>
                                  Alert.alert(
                                    tr("Echwe"),
                                    e instanceof Error ? e.message : tr("Eseye ankò"),
                                  ),
                                ),
                          },
                        ]);
                      }}
                    >
                      <Text style={styles.safetyText}>{tr("Rapòte")}</Text>
                    </Pressable>
                    <Pressable
                      testID={`jobs-block-${item.id}`}
                      style={styles.safetyBtn}
                      onPress={() => {
                        if (!token) {
                          router.push("/auth/login");
                          return;
                        }
                        Alert.alert(tr("Bloke anplwayè"), tr("Ou pap wè anons yo ankò. Kontinye?"), [
                          { text: tr("Anile"), style: "cancel" },
                          {
                            text: tr("Bloke"),
                            style: "destructive",
                            onPress: () =>
                              void blockUser(Number(item.posterId), token)
                                .then(() => {
                                  setBrowse((prev) =>
                                    (prev || []).filter((j) => j.posterId !== item.posterId),
                                  );
                                  Alert.alert(tr("Bloke"), tr("Anplwayè bloke."));
                                })
                                .catch((e: unknown) =>
                                  Alert.alert(
                                    tr("Echwe"),
                                    e instanceof Error ? e.message : tr("Eseye ankò"),
                                  ),
                                ),
                          },
                        ]);
                      }}
                    >
                      <Text style={styles.safetyText}>{tr("Bloke")}</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          }}
        />
      )}

      <Modal visible={!!applying} animationType="slide" transparent onRequestClose={() => setApplying(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{tr("Aplike:")} {applying?.title}</Text>
            <Text style={styles.modalHint}>{tr("Ekri yon ti mesaj (opsyonèl) epi WhatsApp ou.")}</Text>
            <TextInput
              value={coverLetter}
              onChangeText={setCoverLetter}
              placeholder={tr("Poukisa ou se bon kandida…")}
              placeholderTextColor="#94A3B8"
              multiline
              style={[styles.input, { minHeight: 90 }]}
            />
            <TextInput
              value={whatsapp}
              onChangeText={setWhatsapp}
              placeholder="WhatsApp (+509…)"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
              style={styles.input}
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.btnGhost} onPress={() => setApplying(null)}>
                <Text style={styles.btnGhostText}>{tr("Anile")}</Text>
              </Pressable>
              <Pressable
                style={[styles.btn, submitting && { opacity: 0.6 }]}
                onPress={() => void submitApply()}
                disabled={submitting}
              >
                <Text style={styles.btnText}>{submitting ? tr("Ap voye…") : tr("Voye aplikasyon")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  emptyPad: { flexGrow: 1, justifyContent: "center", padding: 24 },
  hero: {
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 20,
    padding: 16,
    overflow: "hidden",
    backgroundColor: colors.flexaGreenDeep,
  },
  heroDecorA: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "rgba(255,255,255,0.08)",
    top: -24,
    right: -10,
  },
  heroDecorB: {
    position: "absolute",
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "rgba(255,255,255,0.06)",
    bottom: 12,
    left: 20,
  },
  heroEyebrow: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  heroTitle: { color: "#fff", fontSize: 22, fontWeight: "900", lineHeight: 28 },
  heroSub: { color: "rgba(255,255,255,0.82)", fontSize: 13, lineHeight: 18, marginTop: 8, marginBottom: 14 },
  heroActions: { flexDirection: "row", gap: 10 },
  heroCtaPrimary: {
    flex: 1,
    borderRadius: 16,
    padding: 12,
    backgroundColor: colors.flexaOrange,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  heroCtaSecondary: {
    flex: 1,
    borderRadius: 16,
    padding: 12,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  heroCtaIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroCtaTitle: { color: "#fff", fontSize: 13, fontWeight: "800" },
  heroCtaMeta: { color: "rgba(255,255,255,0.85)", fontSize: 10, marginTop: 1 },
  featureRow: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginTop: 12,
    gap: 8,
  },
  featureItem: { flex: 1, alignItems: "center", gap: 6 },
  featureIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  featureLabel: { fontSize: 10, fontWeight: "700", color: "#64748B" },
  tabs: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.light.border,
    backgroundColor: "#fff",
  },
  tab: { flex: 1, paddingVertical: 11, alignItems: "center" },
  tabActive: { backgroundColor: colors.flexaGreen },
  tabText: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  tabTextActive: { color: "#fff" },
  identityBanner: {
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    backgroundColor: colors.flexaEmeraldLight,
    padding: 12,
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
  },
  identityText: { color: colors.flexaGreenDeep, fontSize: 12, fontWeight: "600", lineHeight: 17 },
  identityBtn: {
    backgroundColor: colors.flexaGreen,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  identityBtnAlt: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  identityBtnText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  searchWrap: {
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: colors.light.border,
    borderRadius: 14,
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  search: { flex: 1, color: colors.light.text, fontSize: 14 },
  intro: { color: "#64748B", marginBottom: 12, fontSize: 13 },
  banner: { backgroundColor: "#FEF2F2", padding: 10, borderRadius: 12, marginBottom: 10 },
  bannerText: { color: "#B91C1C", fontSize: 13 },
  empty: { fontWeight: "800", color: colors.light.text, marginTop: 8, textAlign: "center" },
  sub: { color: "#94A3B8", textAlign: "center" },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 14,
    marginBottom: 10,
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { fontSize: 16, fontWeight: "800", color: colors.light.text, flex: 1 },
  chip: {
    alignSelf: "flex-start",
    marginTop: 8,
    backgroundColor: colors.flexaEmeraldLight,
    color: colors.flexaGreenDeep,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    fontSize: 11,
    fontWeight: "700",
  },
  desc: { marginTop: 6, color: "#475569", lineHeight: 20, fontSize: 13 },
  meta: { flexDirection: "row", justifyContent: "space-between", marginTop: 10, gap: 8 },
  metaText: { color: "#64748B", fontSize: 12, flex: 1 },
  pay: { fontWeight: "800", color: colors.flexaGreen },
  when: { marginTop: 4, fontSize: 11, color: "#94A3B8" },
  statusNote: { marginTop: 8, fontSize: 12, color: "#64748B", fontWeight: "600" },
  safetyRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  safetyBtn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  safetyText: { fontSize: 12, fontWeight: "800", color: "#0F172A" },
  btn: {
    marginTop: 12,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  btnDisabled: { backgroundColor: "#94A3B8" },
  btnText: { color: "#fff", fontWeight: "800" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    gap: 10,
  },
  modalTitle: { fontSize: 17, fontWeight: "800", color: colors.light.text },
  modalHint: { fontSize: 13, color: "#64748B" },
  input: {
    borderWidth: 1,
    borderColor: colors.light.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.light.text,
    fontSize: 14,
  },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  btnGhost: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.light.border,
    alignItems: "center",
    justifyContent: "center",
  },
  btnGhostText: { fontWeight: "700", color: colors.light.text },
});
