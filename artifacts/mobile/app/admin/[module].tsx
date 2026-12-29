import { useLanguage } from "@/context/LanguageContext";
import { controlLabel } from "@/lib/controlDesign";
import { useAdminControl } from "@/context/AdminControlContext";
import { Redirect } from "expo-router";
import { useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FlexaControlShell } from "@/components/admin/FlexaControlShell";
import { AdminActionList, type ModuleKind } from "@/components/admin/AdminActionList";
import { MORE_MODULES, adminPathAllowed } from "@/lib/adminModules";
import { useMusicEnabled } from "@/lib/musicFeature";
import { useScreenText } from "@/hooks/useScreenText";

const KIND_BY_SLUG: Record<string, ModuleKind> = {
  users: "users",
  listings: "listings",
  moderation: "moderation",
  signalements: "reports",
  payments: "payments",
  "stripe-transactions": "stripe",
  refunds: "refunds",
  boosts: "boosts",
  support: "support",
  "promo-videos": "promo-videos",
  operations: "operations",
  team: "team",
  security: "security",
  deliveries: "deliveries",
  "push-notifications": "push-notifications",
  "driver-applications": "driver-applications",
  "agent-applications": "agent-applications",
  loans: "loans",
  rates: "rates",
  tv: "tv",
  music: "music",
  "vip-subscriptions": "vip",
  "flex-card": "flex-card",
  transactions: "transactions",
  "moncash-transactions": "payments",
  actions: "audit-logs",
  activity: "activity",
  "broadcast-email": "broadcast-email",
  "broadcast-sms": "broadcast-sms",
  appeals: "appeals",
  reports: "reports",
  flagged: "flagged",
  "live-support": "live-support",
  wholesale: "wholesale",
  beauty: "beauty",
  services: "services",
  restaurants: "restaurants",
  autoparts: "autoparts",
  ai: "ai",
  subscriptions: "vip",
  sellers: "users",
  search: "global-search",
  "system-health": "system-health",
  emergency: "emergency",
  mfa: "mfa",
  finance: "finance",
  "delivery-live": "delivery-live",
  "audit-logs": "audit-logs",
};

/** Wallet / MonCash / FM Card / cash-agent / loans ops stay on web for store binaries. */
const STORE_BLOCKED_KINDS = new Set<ModuleKind>([
  "flex-card",
  "transactions",
  "loans",
  "agent-applications",
]);

export default function AdminModuleRoute() {
  const tr = useScreenText();
  const router = useRouter();
  const {role, can, phase} = useAdminControl();
  const musicOn = useMusicEnabled();
  const { module: slug } = useLocalSearchParams<{ module: string }>();
  const key = String(slug || "");
  const def = MORE_MODULES.find((m) => m.slug === key || m.href.endsWith(`/${key}`));
  const kind = KIND_BY_SLUG[key] || KIND_BY_SLUG[def?.href.split("/").pop() ?? ""] || "generic";
  const { lang } = useLanguage();
  const title = def ? controlLabel(lang, def.slug, def.title) : key.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  if (def?.hideInStoreBinary || STORE_BLOCKED_KINDS.has(kind) || key === "moncash-transactions") {
    return (
      <FlexaControlShell activeTab="more">
        <View style={styles.wrap} testID="admin-store-blocked-module">
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>
            {tr("Wallet, card, cash-agent, and loan operations are restricted from this mobile console.")}
          </Text>
          <Pressable
            testID="admin-store-blocked-back"
            style={styles.btn}
            onPress={() => router.replace("/admin" as any)}
          >
            <Text style={styles.btnText}>{tr("Back to Command Center")}</Text>
          </Pressable>
        </View>
      </FlexaControlShell>
    );
  }

  if (phase === "allowed" && (!def || !adminPathAllowed(def.href, role, can))) {
    return <Redirect href="/admin" />;
  }
  if (phase === "allowed" && key === "music" && !musicOn) {
    return (
      <FlexaControlShell activeTab="more">
        <View style={styles.wrap} testID="admin-music-disabled">
          <Text style={styles.title}>{tr("Flexa Music")}</Text>
          <Text style={styles.body}>{tr("Flexa Music is temporarily disabled.")}</Text>
          <Pressable style={styles.btn} onPress={() => router.replace("/admin" as any)}>
            <Text style={styles.btnText}>{tr("Back to Command Center")}</Text>
          </Pressable>
        </View>
      </FlexaControlShell>
    );
  }
  return (
    <FlexaControlShell activeTab="more">
      <AdminActionList slug={def?.slug} kind={kind} title={title}  />
    </FlexaControlShell>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12 },
  title: { fontSize: 20, fontWeight: "900", color: "#0F172A" },
  body: { fontSize: 14, lineHeight: 20, color: "#475569", fontWeight: "600" },
  btn: {
    marginTop: 8,
    backgroundColor: "#146C43",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
});
