import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { FlexaControlShell } from "@/components/admin/FlexaControlShell";
import { Heading, useControlUI } from "@/components/admin/ControlUI";
import { useAuth } from "@/context/AuthContext";
import { useAdminControl } from "@/context/AdminControlContext";
import { apiRequest } from "@/lib/request";

const capabilities = ["users", "bans", "restrictions", "listings", "reports", "support", "orders", "deliveries", "deliveryFinancialActions", "payments", "finance", "refunds", "boosts", "globalSearch", "activityLogs", "globalAudit", "adminTeam", "resetPasswords"] as const;
export default function AdminAccessCenter() {
  return <FlexaControlShell activeTab="more"><AccessCenter /></FlexaControlShell>;
}
function AccessCenter() {
  const c = useControlUI();
  const router = useRouter();
  const { token } = useAuth();
  const { me, phase, roleLabel, refreshAccess } = useAdminControl();
  const [mfa, setMfa] = useState<{ id: number; enabled: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setMfa(null);
    if (phase !== "allowed" || !token || !me?.permissions?.mfa) return;
    void apiRequest<{ enabled: boolean }>("/admin/mfa/status", { token }).then(r => {
      if (active) setMfa({ id: me.id, enabled: r.enabled });
    }).catch(() => {});
    return () => { active = false; };
  }, [token, me?.id, me?.permissions?.mfa, phase, revision]);
  if (phase !== "allowed" || !me) return null;
  const p = me.permissions || {};
  const card = { borderWidth: 1, borderColor: c.border, backgroundColor: c.card, borderRadius: 14, padding: 16, gap: 12 };
  return <ScrollView testID="admin-access-center" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 36 }}>
    <Heading title={c.tr("access")} icon="shield" action={<Pressable accessibilityRole="button" accessibilityLabel={c.tr("accessRefresh")} onPress={() => { setRevision(v => v + 1); void refreshAccess(); }} style={{ padding: 10, marginLeft: "auto" }}><Feather name="refresh-cw" size={20} color={c.green}/></Pressable>} />
    <View style={card}>
      <Text style={{ color: c.muted }}>{c.tr("accessRole")}</Text><Text style={{ color: c.text, fontWeight: "700", fontSize: 19 }}>{roleLabel}</Text>
      <Text style={{ color: c.muted }}>{c.tr("accessScope")}</Text><Text style={{ color: c.text, fontWeight: "600" }}>{me.scopeLevel}</Text>
      <Text style={{ color: c.text }}>{[me.scopeCountries?.join(", ") || me.scopeCountry, me.scopeDepartment, me.scopeCity].filter(Boolean).join(" · ")}</Text>
      <Text style={{ color: c.muted }}>MFA</Text><Text style={{ color: c.text, fontWeight: "600" }}>{!p.mfa ? c.tr("accessUnavailable") : mfa?.id !== me.id ? c.tr("accessUnknown") : c.tr(mfa.enabled ? "accessEnabled" : "accessUnenrolled")}</Text>
      {p.mfa && <Pressable accessibilityRole="button" onPress={() => router.push("/admin/mfa" as any)}><Text style={{ color: c.green, fontWeight: "700" }}>{c.tr("accessManageMfa")}</Text></Pressable>}
    </View>
    <View style={card}>
      <Heading section title={c.tr("accessPermissions")} />
      <Text style={{ color: c.muted }}>{c.tr("accessScopeNote")}</Text>
      {capabilities.map(key => { const permission = key === "reports" ? "moderationReports" : key === "support" ? "supportTickets" : key; return <View key={key} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: c.border }}>
        <Text style={{ color: c.text, flex: 1 }}>{key === "support" ? c.tr("support") : c.tr("access_" + key)}</Text>
        <Feather name={p[permission] ? "check-circle" : "lock"} size={16} color={p[permission] ? c.green : c.muted} />
        <Text style={{ color: p[permission] ? c.green : c.muted, fontWeight: "600" }}>{c.tr(p[permission] ? "accessAllowed" : "accessRestricted")}</Text>
      </View>; })}
      <Text style={{ color: c.muted, fontSize: 12 }}>{c.tr("accessAuditNote")}</Text>
    </View>
    {p.adminTeam && <Pressable accessibilityRole="button" onPress={() => router.push("/admin/team" as any)} style={{ ...card, backgroundColor: c.mint }}><Text style={{ color: c.green, fontWeight: "700" }}>{c.tr("accessManageTeam")}</Text></Pressable>}
  </ScrollView>;
}
