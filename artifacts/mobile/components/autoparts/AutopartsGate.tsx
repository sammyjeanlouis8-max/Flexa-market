import { usePathname, useRouter } from "expo-router";
import React, { useEffect, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { AUTOPARTS_PUBLIC_LAUNCH, canAccessAutoparts } from "@/lib/autopartsAccess";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export function AutopartsGate({
  children,
  requireAuth = false,
}: {
  children: ReactNode;
  requireAuth?: boolean;
}) {
  const { user, isLoading } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const pathname = usePathname() || "";
  const allowed = canAccessAutoparts(user as any);
  const pathNeedsAuth =
    pathname.includes("/register")
    || pathname.includes("/center")
    || pathname.includes("/add-product")
    || pathname.includes("/inventory")
    || pathname.includes("/request")
    || pathname.includes("/garage")
    || pathname.includes("/offers")
    || pathname.includes("/status")
    || pathname.includes("/verification");
  const needsAuth = requireAuth || pathNeedsAuth || !AUTOPARTS_PUBLIC_LAUNCH;

  useEffect(() => {
    if (isLoading) return;
    if (needsAuth && !user) {
      router.replace("/auth/login" as any);
      return;
    }
    if (user && !allowed) {
      router.replace("/" as any);
    }
  }, [isLoading, needsAuth, user, allowed, router]);

  if (isLoading || (needsAuth && !user)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={T.accent} />
      </View>
    );
  }

  if (!allowed) {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>
          {t("autoparts_staffPreviewOnly")
            || "Flexa Autoparts is in Super Admin preview only."}
        </Text>
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: T.blush },
  text: { color: T.muted, textAlign: "center", fontSize: 14, lineHeight: 20 },
});
