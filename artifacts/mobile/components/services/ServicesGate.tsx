import { useFocusEffect, usePathname, useRouter } from "expo-router";
import React, { useCallback, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { SERVICES_PUBLIC_LAUNCH, canAccessServices } from "@/lib/servicesAccess";
import { servicesTheme as T } from "@/lib/servicesTheme";

/** Public browse when SERVICES_PUBLIC_LAUNCH; booking/center paths require login. */
export function ServicesGate({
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
  const allowed = canAccessServices(user as any);
  const pathNeedsAuth =
    pathname.includes("/center") ||
    pathname.includes("/book") ||
    pathname.includes("/onboarding") ||
    pathname.includes("/favorites") ||
    pathname.includes("/bookings") ||
    pathname.includes("/quote") ||
    pathname.includes("/my-") ||
    pathname.includes("/digital/sell") ||
    pathname.includes("/digital/orders") ||
    pathname.includes("/provider/edit");
  const needsAuth = requireAuth || pathNeedsAuth || !SERVICES_PUBLIC_LAUNCH;

  // usePathname is global. A retained layout must not redirect a different
  // screen, or act on the previous path while this layout is mounting.
  const inModule = pathname === "/services" || pathname.startsWith("/services/");
  useFocusEffect(
    useCallback(() => {
      if (isLoading || !inModule) return;
      if (needsAuth && !user) {
        router.replace("/auth/login");
        return;
      }
      if (user && !allowed) {
        router.replace("/");
      }
    }, [inModule, isLoading, needsAuth, user, allowed, router]),
  );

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
          {t("services_staffPreviewOnly")
            || "Flexa Services is in Super Admin preview only."}
        </Text>
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: T.blushSoft },
  text: { color: T.muted, textAlign: "center", fontSize: 14, lineHeight: 20 },
});
