import { Person, PreviewRow, Thumb } from "@/components/admin/AdminPreview";
import { Status } from "@/components/admin/ControlRecords";
import { humanize } from "@/lib/adminPhrases";
import { Field } from "@/components/admin/ControlRecords";
import { useControlUI } from "@/components/admin/ControlUI";
import { useAdminControl } from "@/context/AdminControlContext";
import { Redirect } from "expo-router";
/**
 * Super Admin restaurant detail — identity docs, menu, reports, moderation.
 * Private docs load via authenticated API proxy (signed Wasabi URLs).
 */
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
import { FlexaControlShell } from "@/components/admin/FlexaControlShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getApiBase } from "@/lib/api";
import {
  decideRestaurantApplication,
  decideRestaurantIdentity,
  fetchAdminRestaurantDetail,
  moderateRestaurantMenuItem,
  requestRestaurantIdentityDocuments,
  revokeRestaurantIdentity,
  setRestaurantVisibilityAdmin,
  suspendRestaurantAdmin,
} from "@/lib/restaurantApi";

export default function AdminRestaurantDetailScreen() {
  const styles=useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const restaurantId = Number(id) || 0;
  const { token } = useAuth();
  const { phase, isSuperAdmin } = useAdminControl();
  const { t } = useLanguage();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !isSuperAdmin || phase !== "allowed" || !restaurantId) return;
    setErr(null);
    try {
      const d = await fetchAdminRestaurantDetail(restaurantId, { token });
      setData(d);
    } catch (e: any) {
      setErr(e?.message || "Failed to load");
    }
  }, [token, restaurantId, isSuperAdmin, phase]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function openPrivateDoc(path: string | null | undefined) {
    if (!path || !token) return;
    const url = path.startsWith("http") ? path : `${getApiBase().replace(/\/api\/?$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
    // Prefer absolute API path through getApiBase host.
    const apiUrl = path.startsWith("/api/")
      ? `${getApiBase().replace(/\/api$/, "")}${path}`
      : url;
    try {
      // Fetch with auth — follow redirect to signed URL without caching.
      const res = await fetch(apiUrl, {
        headers: { Authorization: `Bearer ${token}`, Accept: "*/*" },
        redirect: "follow",
      });
      if (!res.ok) {
        Alert.alert("Document", `Access denied (${res.status})`);
        return;
      }
      const finalUrl = res.url;
      await Linking.openURL(finalUrl);
    } catch (e: any) {
      Alert.alert("Document", e?.message || "Could not open document");
    }
  }

  if (phase === "allowed" && !isSuperAdmin) return <Redirect href="/admin" />;
  if (loading) {
    return (
      <FlexaControlShell activeTab="more">
        <ActivityIndicator style={{ marginTop: 40 }} />
      </FlexaControlShell>
    );
  }

  const r = data?.restaurant;
  const owner = data?.owner;
  const identity = data?.identity;

  return (
    <FlexaControlShell activeTab="more">
      <ScrollView contentContainerStyle={styles.pad}>

        {err ? <Text style={styles.err}>{err}</Text> : null}
        {!r ? (
          <Text style={styles.meta}>Restaurant not found</Text>
        ) : (
          <>
            <PreviewRow media={<Thumb uri={r.logoUrl || r.coverUrl} size={72} icon="coffee" zoom />} title={r.name}
              meta={`#${r.id} · ${r.country} · ID ${humanize(r.identityStatus)}`}>
              {!!r.status && <Status value={r.status} />}
            </PreviewRow>
            <View style={styles.actions}>
              <Btn
                label={t("restaurant_previewAsCustomer") || "Preview (customer view)"}
                disabled={false}
                onPress={() =>
                  router.push({
                    pathname: "/restaurant/[id]",
                    params: { id: String(restaurantId), previewAsCustomer: "1" },
                  } as any)
                }
              />
            </View>

            <Section title="1. Business information">
              <Line label="Type" value={r.businessType} />
              <Line label="City" value={`${r.city}, ${r.country}`} />
              <Line label="Phone" value={r.phone || "—"} />
              <Line label="Description" value={r.description || "—"} />
            </Section>

            <Section title="2. Owner information">
              {owner?.name ? <Person name={owner.name} avatar={owner.avatar} /> : <Line label="Name" value="—" />}
              <Line label="Email" value={owner?.email || "—"} />
              <Line label="Country" value={owner?.country || "—"} />
              <Line label="Market KYC" value={owner?.kycStatus || "—"} />
            </Section>

            <Section title="3. Identity verification">
              <Line label="Status" value={identity?.status || r.identityStatus} />
              <Line label="Document" value={identity?.documentType || "—"} />
              <Line label="Legal name" value={identity?.legalName || "—"} />
              <Line
                label="Submitted"
                value={identity?.submittedAt ? new Date(identity.submittedAt).toLocaleString() : "—"}
              />
              <View style={styles.actions}>
                {identity?.id ? (
                  <>
                    <Btn
                      label={t("restaurant_adminApproveIdentity") || "Approve identity"}
                      disabled={busy}
                      onPress={() =>
                        void run(() =>
                          decideRestaurantIdentity(
                            identity.id,
                            { decision: "verified" },
                            { token: token! },
                          ),
                        )
                      }
                    />
                    <Btn
                      label={t("restaurant_adminRejectIdentity") || "Reject identity"}
                      danger
                      disabled={busy}
                      onPress={() =>
                        Alert.alert("Reject?", "Owner must re-upload.", [
                          { text: "Cancel", style: "cancel" },
                          {
                            text: "Reject",
                            style: "destructive",
                            onPress: () =>
                              void run(() =>
                                decideRestaurantIdentity(
                                  identity.id,
                                  { decision: "rejected", rejectionReason: "Documents unclear" },
                                  { token: token! },
                                ),
                              ),
                          },
                        ])
                      }
                    />
                  </>
                ) : null}
                <Btn
                  label="Revoke approval"
                  danger
                  disabled={busy}
                  onPress={() =>
                    Alert.alert("Revoke identity?", undefined, [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Revoke",
                        style: "destructive",
                        onPress: () =>
                          void run(() =>
                            revokeRestaurantIdentity(
                              restaurantId,
                              { reason: "Revoked by Super Admin" },
                              { token: token! },
                            ),
                          ),
                      },
                    ])
                  }
                />
                <Btn
                  label="Request new documents"
                  disabled={busy}
                  onPress={() =>
                    void run(() =>
                      requestRestaurantIdentityDocuments(
                        restaurantId,
                        { reason: "Please upload clearer identity documents" },
                        { token: token! },
                      ),
                    )
                  }
                />
              </View>
            </Section>

            <Section title="4. Documents">
              <Text style={styles.hint}>
                Private signed links — staff access is audited. No public URLs.
              </Text>
              <Btn
                label={`${t("restaurant_adminViewDocuments") || "View"} ID front`}
                disabled={!identity?.documentFrontUrl || busy}
                onPress={() => void openPrivateDoc(identity?.documentFrontUrl)}
              />
              <Btn
                label="View ID back"
                disabled={!identity?.documentBackUrl || busy}
                onPress={() => void openPrivateDoc(identity?.documentBackUrl)}
              />
              <Btn
                label="View selfie"
                disabled={!identity?.selfieUrl || busy}
                onPress={() => void openPrivateDoc(identity?.selfieUrl)}
              />
            </Section>

            <Section title="5. Menu and products">
              {(data?.menu || []).slice(0, 40).map((m: any) => (
                <View key={m.id} style={styles.menuRow}>
                  <PreviewRow media={<Thumb uri={m.photos?.[0]} size={52} icon="coffee" />} title={m.name}
                    meta={`${m.price} ${m.currency}${m.isDeleted ? " · removed" : m.available ? "" : " · hidden"}`} />
                  <View style={styles.actions}>
                    <Btn
                      label="Hide"
                      disabled={busy}
                      onPress={() =>
                        void run(() =>
                          moderateRestaurantMenuItem(
                            restaurantId,
                            m.id,
                            { action: "hide", reason: "Hidden by admin" },
                            { token: token! },
                          ),
                        )
                      }
                    />
                    <Btn
                      label="Remove"
                      danger
                      disabled={busy}
                      onPress={() =>
                        Alert.alert("Remove menu item?", m.name, [
                          { text: "Cancel", style: "cancel" },
                          {
                            text: "Remove",
                            style: "destructive",
                            onPress: () =>
                              void run(() =>
                                moderateRestaurantMenuItem(
                                  restaurantId,
                                  m.id,
                                  { action: "remove", reason: "Removed by admin" },
                                  { token: token! },
                                ),
                              ),
                          },
                        ])
                      }
                    />
                    <Btn
                      label="Restore"
                      disabled={busy}
                      onPress={() =>
                        void run(() =>
                          moderateRestaurantMenuItem(
                            restaurantId,
                            m.id,
                            { action: "restore" },
                            { token: token! },
                          ),
                        )
                      }
                    />
                  </View>
                </View>
              ))}
              {!data?.menu?.length ? <Text style={styles.meta}>No menu items</Text> : null}
            </Section>

            <Section title="6. Reports">
              {(data?.reports || []).slice(0, 20).map((rep: any) => (
                <View key={rep.id} style={{ gap: 4, paddingVertical: 6 }}>
                  <Person name={rep.personName} avatar={rep.personAvatar} />
                  <Text style={styles.meta}>#{rep.id} · {humanize(rep.reason)} · {humanize(rep.status)} · {rep.details?.slice?.(0, 80)}</Text>
                </View>
              ))}
              {!data?.reports?.length ? <Text style={styles.meta}>No reports</Text> : null}
            </Section>

            <Section title="7. Moderation history">
              {(data?.moderationHistory || []).slice(0, 30).map((log: any) => (
                <View key={log.id} style={{ gap: 4, paddingVertical: 6 }}>
                  <Person name={log.personName || `#${log.actorId}`} avatar={log.personAvatar} />
                  <Text style={styles.meta}>
                    {new Date(log.createdAt).toLocaleString()} · {humanize(log.action)}
                    {log.details ? ` — ${String(log.details).slice(0, 100)}` : ""}
                  </Text>
                </View>
              ))}
            </Section>

            <Section title="Restaurant actions">
              <View style={styles.actions}>
                <Btn
                  label="Approve application"
                  disabled={busy}
                  onPress={() =>
                    Alert.alert("Approve?", r.name, [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Approve",
                        onPress: () =>
                          void run(() =>
                            decideRestaurantApplication(
                              restaurantId,
                              { decision: "approved" },
                              { token: token! },
                            ),
                          ),
                      },
                    ])
                  }
                />
                <Btn
                  label={t("restaurant_adminSuspend") || "Suspend"}
                  danger
                  disabled={busy}
                  onPress={() =>
                    Alert.alert("Suspend?", r.name, [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Suspend",
                        style: "destructive",
                        onPress: () =>
                          void run(() =>
                            suspendRestaurantAdmin(
                              restaurantId,
                              { reason: "Suspended by Super Admin" },
                              { token: token! },
                            ),
                          ),
                      },
                    ])
                  }
                />
                <Btn
                  label={t("restaurant_adminReactivate") || "Reactivate"}
                  disabled={busy}
                  onPress={() =>
                    void run(() =>
                      setRestaurantVisibilityAdmin(
                        restaurantId,
                        { action: "reactivate", reason: "Reactivated by Super Admin" },
                        { token: token! },
                      ),
                    )
                  }
                />
                <Btn
                  label={t("restaurant_adminHide") || "Hide"}
                  disabled={busy}
                  onPress={() =>
                    void run(() =>
                      setRestaurantVisibilityAdmin(
                        restaurantId,
                        { action: "hide", reason: "Hidden by Super Admin" },
                        { token: token! },
                      ),
                    )
                  }
                />
                <Btn
                  label="Restore visibility"
                  disabled={busy}
                  onPress={() =>
                    void run(() =>
                      setRestaurantVisibilityAdmin(
                        restaurantId,
                        { action: "restore", reason: "Restored by Super Admin" },
                        { token: token! },
                      ),
                    )
                  }
                />
                <Btn
                  label={t("restaurant_adminRemove") || "Remove restaurant"}
                  danger
                  disabled={busy}
                  onPress={() =>
                    Alert.alert(
                      "Soft-remove restaurant?",
                      "Orders and financial records are preserved. Restaurant is closed publicly.",
                      [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Remove",
                          style: "destructive",
                          onPress: () =>
                            void run(() =>
                              setRestaurantVisibilityAdmin(
                                restaurantId,
                                { action: "remove", reason: "Soft-removed by Super Admin" },
                                { token: token! },
                              ),
                            ),
                        },
                      ],
                    )
                  }
                />
              </View>
            </Section>
          </>
        )}
      </ScrollView>
    </FlexaControlShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const styles=useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return <Field label={label} value={value}/>;
}

function Btn({
  label,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const styles=useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.btn, danger && styles.btnDanger, disabled && { opacity: 0.45 }, { marginTop: 6 }]}
    >
      <Text style={styles.btnText}>{label}</Text>
    </Pressable>
  );
}

function useStyles(){
  const ui=useControlUI();
  return React.useMemo(()=>StyleSheet.create({
  pad: { width:"100%",maxWidth:820,alignSelf:"center",padding:16, paddingBottom: 48 },
  back: { color: "#096841", fontWeight: "800", marginBottom: 8 },
  title: { fontSize: 26, fontWeight: "800", color: ui.text },
  section: {
    marginTop: 14,
    backgroundColor: ui.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
  },
  sectionTitle: { fontSize: 18, fontWeight: "800", color: ui.text, marginBottom: 8 },
  meta: { fontSize: 13, color: ui.muted, marginBottom: 4, lineHeight: 18 },
  hint: { fontSize: 12, color: "#94A3B8", marginBottom: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  btn: {
    backgroundColor: "#096841",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  btnDanger: { backgroundColor: "#B91C1C" },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  menuRow: { marginBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: ui.border, paddingBottom: 8 },
  rowTitle: { fontSize: 14, fontWeight: "700", color: ui.text },
  err: { color: "#B91C1C", fontWeight: "700", marginBottom: 8 },
}),[ui.isDark]);
}
