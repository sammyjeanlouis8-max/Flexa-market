import { useFocusEffect, usePathname, useRouter } from "expo-router";
import React, { useCallback, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { canAccessWholesale, canAccessWholesaleAdmin, WHOLESALE_PUBLIC_LAUNCH } from "@/lib/wholesaleAccess";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { WholesaleShell } from "./WholesaleShell";

/**
 * Flexa Wholesale access gate (parity with marketplace WholesalePageGate).
 * - Public launch ON → guests may browse catalog/hub routes.
 * - requireAuth / seller / admin / account routes still force login.
 */
export function WholesaleGate({
  children,
  requireAuth = false,
}: {
  children: ReactNode;
  requireAuth?: boolean;
}) {
  const { user, token, isLoading } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const pathname = usePathname() || "";
  const adminPath = pathname.includes("/wholesale/admin");
  const allowed = adminPath ? canAccessWholesaleAdmin(user) : canAccessWholesale(user);

  const pathNeedsAuth =
    requireAuth ||
    pathname.includes("/wholesale/seller") ||
    pathname.includes("/wholesale/admin") ||
    pathname.includes("/wholesale/favorites") ||
    pathname.includes("/wholesale/inquiries") ||
    pathname.includes("/wholesale/disputes") ||
    pathname.includes("/wholesale/notifications") ||
    pathname.includes("/wholesale/quotes") ||
    pathname.includes("/wholesale/verification");

  const needsAuth = pathNeedsAuth || !WHOLESALE_PUBLIC_LAUNCH;

  // All retained screens see the same global pathname. Only the focused
  // Wholesale screen may redirect, and only after its own route is current.
  const inModule = pathname === "/wholesale" || pathname.startsWith("/wholesale/");
  useFocusEffect(
    useCallback(() => {
      if (isLoading || !inModule) return;
      if (needsAuth && !token) {
        router.replace("/auth/login");
      }
    }, [inModule, isLoading, needsAuth, token, router]),
  );

  if (isLoading || (needsAuth && !token)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={T.accent} />
      </View>
    );
  }

  if (!allowed) {
    return (
      <WholesaleShell
        title={t("wholesale_gateTitle") || "Flexa Wholesale"}
        subtitle={t("wholesale_gateSubtitle") || "Preview access restricted"}
      >
        <View style={styles.card}>
          <Text style={styles.title}>{t("wholesale_gateTitle") || "Flexa Wholesale"}</Text>
          <Text style={styles.body}>
            {t("wholesale_gateSubtitle") || "Preview access restricted"}
          </Text>
        </View>
      </WholesaleShell>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: T.mintSoft },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 16, fontWeight: "800", color: T.ink },
  body: { marginTop: 8, fontSize: 14, color: T.muted, lineHeight: 20 },
});
