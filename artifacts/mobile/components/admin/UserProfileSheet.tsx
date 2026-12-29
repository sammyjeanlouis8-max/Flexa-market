import React, { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, formatWhen } from "@/lib/request";
import { amountText } from "@/lib/controlDesign";
import { humanize } from "@/lib/adminPhrases";
import { ControlSheet, useControlUI } from "./ControlUI";
import { Avatar, Field } from "./ControlRecords";
import { ModuleMetric } from "./ModuleMetric";
import { Thumb, usePhrase } from "./AdminPreview";

const ROLES: Record<string, string> = {
  superadmin: "Super Admin", admin: "Admin", moderator: "Moderator", support: "Support agent",
  user: "Member", buyer: "Buyer", seller: "Seller", driver: "Driver",
};

export function useRoleLabel() {
  const ph = usePhrase();
  return (role?: string | null) => ph(ROLES[String(role || "user").toLowerCase()] ?? humanize(role));
}

export function RoleBadge({ role }: { role?: string | null }) {
  const c = useControlUI();
  const label = useRoleLabel();
  const key = String(role || "user").toLowerCase();
  const staff = ["superadmin", "admin", "moderator", "support"].includes(key);
  return (
    <View style={[s.badge, { backgroundColor: staff ? c.mint : c.chip }]}>
      {staff && <Feather name="shield" size={11} color={c.green} />}
      <Text style={[s.badgeText, { color: staff ? c.green : c.muted }]}>{label(key)}</Text>
    </View>
  );
}

export function staffScope(u: any): string {
  let countries = "";
  try {
    const parsed = typeof u.adminScopeCountries === "string" ? JSON.parse(u.adminScopeCountries) : u.adminScopeCountries;
    if (Array.isArray(parsed)) countries = parsed.join(", ");
  } catch { /* ignore malformed scope */ }
  return [countries || u.adminScopeCountry, u.adminScopeDepartment, u.adminScopeCity].filter(Boolean).join(" · ");
}

export type VerificationAction = { action: "verify" | "reject" | "unverify"; reason?: string };

export function UserProfileSheet({ user, close, children, onVerification, canViewDocuments }: {
  user: any; close: () => void; children?: ReactNode; onVerification?: (v: VerificationAction) => void; canViewDocuments?: boolean;
}) {
  const c = useControlUI();
  const ph = usePhrase();
  const { token } = useAuth();
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState("");
  const [docs, setDocs] = useState<{ documentUrl?: string | null; selfieUrl?: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    apiRequest<any>(`/admin/users/${user.id}`, { token })
      .then((res) => { if (alive) setDetail(res); })
      .catch(() => { if (alive) setDetail(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [user.id, token]);

  const u = { ...user, ...(detail?.user ?? {}) };
  const o = detail?.overview;
  const name = u.name || u.email || `#${u.id}`;
  const scope = staffScope(u);
  const rows: [string, unknown][] = [
    ["Email", u.emailDisplay || u.email],
    ["Phone", u.phoneDisplay || u.phone],
    ["Address", u.address?.display || [u.location, u.country].filter(Boolean).join(", ")],
    ["Member since", u.createdAt ? formatWhen(u.createdAt) : null],
    ["Last seen", u.isOnline ? ph("Online") : u.lastSeenAt ? formatWhen(u.lastSeenAt) : null],
  ];
  if (u.isAdmin || u.isSuperAdmin) rows.push(["Assigned area", scope || c.tr("global")]);

  return (
    <ControlSheet title={ph("Profile")} close={close}>
      <View style={s.hero}>
        <Avatar name={name} uri={u.avatar} size={96} online={!!u.isOnline} />
        <View style={s.nameRow}>
          <Text style={[s.name, { color: c.text }]}>{name}</Text>
          {u.isVerified && <Feather name="check-circle" size={18} color={c.green} />}
        </View>
        <Text style={{ color: c.muted }}>{u.displayId || `FM-${u.id}`}</Text>
        <View style={s.badges}>
          <RoleBadge role={u.isSuperAdmin ? "superadmin" : u.role} />
          {(u.roles ?? []).filter((r: string) => ["buyer", "seller", "driver"].includes(r.toLowerCase()) && r.toLowerCase() !== String(u.role).toLowerCase()).map((r: string) => <RoleBadge key={r} role={r} />)}
        </View>
      </View>
      {loading && <ActivityIndicator color={c.green} />}
      {o && (
        <View style={s.grid}>
          <ModuleMetric label={ph("Listings")} value={o.listingCount ?? 0} icon="package" />
          <ModuleMetric label={ph("Purchases")} value={o.ordersBought ?? 0} icon="shopping-cart" />
          <ModuleMetric label={ph("Sales")} value={o.ordersSold ?? 0} icon="shopping-bag" />
          <ModuleMetric label={ph("Sales total")} value={amountText(o.netSales ?? 0, o.currency || "USD")} icon="dollar-sign" />
        </View>
      )}
      <View>
        {rows.filter(([, v]) => !!v).map(([label, value]) => <Field key={label} label={ph(label)} value={String(value)} />)}
      </View>
      {onVerification && detail?.user && (u.isVerified || u.kycReady) && (
        <View style={[s.box, { borderColor: c.border }]}>
          <Text style={[s.boxTitle, { color: c.text }]}>{ph("Identity verification")}</Text>
          {u.kycReady && !u.isVerified && canViewDocuments && !docs && (
            <Pressable accessibilityRole="button" onPress={() => void apiRequest<any>(`/admin/kyc/${u.id}/documents`, { token }).then(setDocs).catch(() => setDocs({}))}>
              <Text style={{ color: c.green, fontWeight: "700" }}>{ph("Documents")}</Text>
            </Pressable>
          )}
          {docs && <View style={s.actions}><Thumb uri={docs.documentUrl} size={110} icon="file-text" zoom /><Thumb uri={docs.selfieUrl} size={110} icon="user" zoom /></View>}
          <TextInput value={reason} onChangeText={setReason} maxLength={450} placeholder={ph("Reason")} placeholderTextColor={c.muted}
            style={[s.input, { color: c.text, borderColor: c.border, backgroundColor: c.input }]} />
          <View style={s.actions}>
            {u.isVerified ? (
              <Action label={ph("Unverify")} danger disabled={!reason.trim()} onPress={() => onVerification({ action: "unverify", reason: reason.trim() })} />
            ) : <>
              <Action label={ph("Verify")} onPress={() => onVerification({ action: "verify" })} />
              <Action label={ph("Reject")} danger disabled={!reason.trim()} onPress={() => onVerification({ action: "reject", reason: reason.trim() })} />
            </>}
          </View>
        </View>
      )}
      {children}
    </ControlSheet>
  );
}

function Action({ label, onPress, danger, disabled }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const c = useControlUI();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={[s.action, { backgroundColor: danger ? c.card : "#096841", borderColor: danger ? c.danger : "#096841" }, disabled && { opacity: 0.45 }]}>
      <Text style={{ color: danger ? c.danger : "#fff", fontWeight: "700", fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  boxTitle: { fontSize: 15, fontWeight: "700" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 44, fontSize: 15 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 11, borderWidth: 1 },
  hero: { alignItems: "center", gap: 6, paddingVertical: 8 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  name: { fontSize: 22, fontWeight: "800", textAlign: "center", flexShrink: 1 },
  badges: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, alignSelf: "flex-start" },
  badgeText: { fontSize: 11, fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});
