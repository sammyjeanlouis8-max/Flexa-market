import { Alert } from "@/lib/actionAlert";
import { useAdminDialogs } from "@/components/admin/AdminDialogs";
import { useScreenText } from "@/hooks/useScreenText";
import { Heading } from "@/components/admin/ControlUI";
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
import { apiRequest } from "@/lib/request";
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
import { RetryError } from "@/components/RetryError";

export default function AdminRestaurantDetailScreen() {
  const tr = useScreenText();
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
      setErr(e?.message || tr("Failed to load"));
    }
  }, [token, restaurantId, isSuperAdmin, phase]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const c = useControlUI();
  const { confirm, askReason, closeReason, reasonSheet } = useAdminDialogs(busy);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      closeReason();
      await load();
    } catch (e: any) {
      Alert.alert(tr("Error"), e?.message || tr("Action failed"));
    } finally {
      setBusy(false);
    }
  }

  async function openPrivateDoc(path: string | null | undefined) {
    if (!path || !token) return;
    try {
      const res = await apiRequest<{ url?: string }>(`${path.replace(/^\/api/, "")}&format=json`, { token });
      if (!res?.url) throw new Error("Could not open document");
      if (!/^https:\/\//i.test(res.url)) throw new Error(tr("Error"));
      await Linking.openURL(res.url);
    } catch (e: any) {
      Alert.alert(tr("Document"), e?.message || tr("Could not open document"));
    }
  }

  const st = (value: unknown) => c.tr(String(value || "—"), String(value || "—").replace(/_/g, " "));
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

        {err ? <RetryError message={err} onRetry={() => load()} /> : null}
        {!r ? (
          <Text style={styles.meta}>{tr("Restaurant not found")}</Text>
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

            <Section title={tr("1. Business information")}>
              <Line label={tr("Type")} value={st(r.businessType)} />
              <Line label={tr("City")} value={`${r.city}, ${r.country}`} />
              <Line label={tr("Phone")} value={r.phone || "—"} />
              <Line label={tr("Description")} value={r.description || "—"} />
            </Section>

            <Section title={tr("2. Owner information")}>
              {owner?.name ? <Person name={owner.name} avatar={owner.avatar} /> : <Line label={tr("Name")} value="—" />}
              <Line label={tr("Email")} value={owner?.email || "—"} />
              <Line label={tr("Country")} value={owner?.country || "—"} />
              <Line label={tr("Market KYC")} value={owner?.kycStatus || "—"} />
            </Section>

            <Section title={tr("3. Identity verification")}>
              <Line label={tr("Status")} value={st(identity?.status || r.identityStatus)} />
              <Line label={tr("Document")} value={st(identity?.documentType)} />
              <Line label={tr("Legal name")} value={identity?.legalName || "—"} />
              <Line
                label={tr("Submitted")}
                value={identity?.submittedAt ? new Date(identity.submittedAt).toLocaleString() : "—"}
              />
              <View style={styles.actions}>
                {identity?.id ? (
                  <>
                    <Btn
                      label={t("restaurant_adminApproveIdentity") || "Approve identity"}
                      disabled={busy}
                      onPress={() =>
                        confirm(tr("Approve the identity of {0}?", identity.legalName || r.name), () => void run(() =>
                          decideRestaurantIdentity(
                            identity.id,
                            { decision: "verified" },
                            { token: token! },
                          ),
                        ))
                      }
                    />
                    <Btn
                      label={t("restaurant_adminRejectIdentity") || "Reject identity"}
                      danger
                      disabled={busy}
                      onPress={() =>
                        askReason(tr("Reject the identity of {0}? The owner must send the documents again.", identity.legalName || r.name), (reason) => void run(() => decideRestaurantIdentity(identity.id, { decision: "rejected", rejectionReason: reason }, { token: token! })))
                      }
                    />
                  </>
                ) : null}
                <Btn
                  label={tr("Revoke approval")}
                  danger
                  disabled={busy || r.identityStatus !== "verified"}
                  onPress={() =>
                    askReason(tr("Revoke the identity approval of {0}?", r.name), (reason) => void run(() => revokeRestaurantIdentity(restaurantId, { reason }, { token: token! })))
                  }
                />
                <Btn
                  label={tr("Request new documents")}
                  disabled={busy}
                  onPress={() =>
                    askReason(tr("Which documents must the owner send again?"), (reason) => void run(() => requestRestaurantIdentityDocuments(restaurantId, { reason }, { token: token! })))
                  }
                />
              </View>
            </Section>

            <Section title={tr("4. Documents")}>
              <Text style={styles.hint}>
                {tr("Private documents. Every opening is recorded.")}
              </Text>
              <Btn
                label={tr("View ID front")}
                disabled={!identity?.documentFrontUrl || busy}
                onPress={() => void openPrivateDoc(identity?.documentFrontUrl)}
              />
              <Btn
                label={tr("View ID back")}
                disabled={!identity?.documentBackUrl || busy}
                onPress={() => void openPrivateDoc(identity?.documentBackUrl)}
              />
              <Btn
                label={tr("View selfie")}
                disabled={!identity?.selfieUrl || busy}
                onPress={() => void openPrivateDoc(identity?.selfieUrl)}
              />
            </Section>

            <Section title={tr("5. Menu and products")}>
              {(data?.menu || []).slice(0, 40).map((m: any) => (
                <View key={m.id} style={styles.menuRow}>
                  <PreviewRow media={<Thumb uri={m.photos?.[0]} size={52} icon="coffee" />} title={m.name}
                    meta={`${m.price} ${m.currency}${m.isDeleted ? " · removed" : m.available ? "" : " · hidden"}`} />
                  <View style={styles.actions}>
                    <Btn
                      label={tr("Hide")}
                      disabled={busy || !m.available}
                      onPress={() =>
                        askReason(tr("Hide {0} from the menu?", m.name), (reason) => void run(() => moderateRestaurantMenuItem(restaurantId, m.id, { action: "hide", reason }, { token: token! })))
                      }
                    />
                    <Btn
                      label={tr("Remove")}
                      danger
                      disabled={busy || !!m.isDeleted}
                      onPress={() =>
                        askReason(tr("Remove {0} from the menu?", m.name), (reason) => void run(() => moderateRestaurantMenuItem(restaurantId, m.id, { action: "remove", reason }, { token: token! })))
                      }
                    />
                    <Btn
                      label={tr("Restore")}
                      disabled={busy || !!m.available}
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
              {!data?.menu?.length ? <Text style={styles.meta}>{tr("No menu items")}</Text> : null}
            </Section>

            <Section title={tr("6. Reports")}>
              {(data?.reports || []).slice(0, 20).map((rep: any) => (
                <View key={rep.id} style={{ gap: 4, paddingVertical: 6 }}>
                  <Person name={rep.personName} avatar={rep.personAvatar} />
                  <Text style={styles.meta}>#{rep.id} · {humanize(rep.reason)} · {humanize(rep.status)} · {rep.details?.slice?.(0, 80)}</Text>
                </View>
              ))}
              {!data?.reports?.length ? <Text style={styles.meta}>{tr("No reports")}</Text> : null}
            </Section>

            <Section title={tr("7. Moderation history")}>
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

            {reasonSheet}
            <Section title={tr("Restaurant actions")}>
              <View style={styles.actions}>
                <Btn
                  label={tr("Approve application")}
                  disabled={busy || ["approved", "published"].includes(r.status)}
                  onPress={() =>
                    confirm(tr("Approve the application of {0}?", r.name), () => void run(() => decideRestaurantApplication(restaurantId, { decision: "approved" }, { token: token! })))
                  }
                />
                <Btn
                  label={t("restaurant_adminSuspend") || "Suspend"}
                  danger
                  disabled={busy || r.status === "suspended"}
                  onPress={() =>
                    askReason(tr("Suspend {0}?", r.name), (reason) => void run(() => suspendRestaurantAdmin(restaurantId, { reason }, { token: token! })))
                  }
                />
                <Btn
                  label={t("restaurant_adminReactivate") || "Reactivate"}
                  disabled={busy || r.status !== "suspended"}
                  onPress={() =>
                    askReason(tr("Reactivate {0}?", r.name), (reason) => void run(() => setRestaurantVisibilityAdmin(restaurantId, { action: "reactivate", reason }, { token: token! })))
                  }
                />
                <Btn
                  label={t("restaurant_adminHide") || "Hide"}
                  disabled={busy || !!r.temporarilyClosed}
                  onPress={() =>
                    askReason(tr("Hide {0} from the public?", r.name), (reason) => void run(() => setRestaurantVisibilityAdmin(restaurantId, { action: "hide", reason }, { token: token! })))
                  }
                />
                <Btn
                  label={tr("Restore visibility")}
                  disabled={busy || !r.temporarilyClosed && r.status !== "closed"}
                  onPress={() =>
                    askReason(tr("Make {0} visible again?", r.name), (reason) => void run(() => setRestaurantVisibilityAdmin(restaurantId, { action: "restore", reason }, { token: token! })))
                  }
                />
                <Btn
                  label={t("restaurant_adminRemove") || "Remove restaurant"}
                  danger
                  disabled={busy || r.status === "closed"}
                  onPress={() =>
                    askReason(tr("Close {0} to the public? Orders and financial records are kept.", r.name), (reason) => void run(() => setRestaurantVisibilityAdmin(restaurantId, { action: "remove", reason }, { token: token! })))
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
  const tr = useScreenText();
  const styles=useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{tr(title)}</Text>
      {children}
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const tr = useScreenText();
  return <Field label={tr(label)} value={value}/>;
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
  const tr = useScreenText();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[styles.btn, danger && styles.btnDanger, disabled && { opacity: 0.45 }, { marginTop: 6 }]}
    >
      <Text style={styles.btnText}>{tr(label)}</Text>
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
  hint: { fontSize: 12, color: ui.muted, marginBottom: 8 },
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
