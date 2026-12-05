import { usePathname, useRouter } from "expo-router";
import React, { useEffect, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { canAccessWholesale, WHOLESALE_PUBLIC_LAUNCH } from "@/lib/wholesaleAccess";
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
  const router = useRouter();
  const pathname = usePathname() || "";
  const allowed = canAccessWholesale(user);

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

  useEffect(() => {
    if (isLoading) return;
    if (needsAuth && !token) {
      router.replace("/auth/login");
    }
  }, [isLoading, needsAuth, token, router]);

  if (isLoading || (needsAuth && !token)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={T.accent} />
      </View>
    );
  }

  if (!allowed) {
    return (
      <WholesaleShell title="Flexa Wholesale" subtitle="Preview access restricted">
        <View style={styles.card}>
          <Text style={styles.title}>Staff preview only</Text>
          <Text style={styles.body}>
            Flexa Wholesale is in staff preview on the shared Market database. Flip
            WHOLESALE_PUBLIC_LAUNCH when ready for all users.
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
