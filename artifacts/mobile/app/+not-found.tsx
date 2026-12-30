import { Link, Redirect, Stack, usePathname } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useScreenText } from "@/hooks/useScreenText";

/**
 * Unknown routes. Legacy Wallet / FM Card / BNPL deep links never render wallet UI —
 * they bounce to Orders. Wallet route files were removed from the native app.
 */
export default function NotFoundScreen() {
  const tr = useScreenText();
  const pathname = usePathname() || "";
  const path = pathname.split("?")[0] || "";
  if (
    path === "/wallet" ||
    path.startsWith("/wallet/") ||
    path === "/wallet-transfer" ||
    path === "/wallet-history" ||
    path === "/wallet-card" ||
    path === "/wallet-cashout" ||
    path.startsWith("/wallet-") ||
    path === "/moncash" ||
    path.startsWith("/moncash/") ||
    path === "/bnpl" ||
    path === "/flex-card-repay" ||
    path.startsWith("/flex-card") ||
    path === "/loans" ||
    path === "/credit-score" ||
    path === "/credit" ||
    path === "/agents" ||
    path.startsWith("/agents/")
  ) {
    return <Redirect href="/orders" />;
  }

  return (
    <>
      <Stack.Screen options={{ title: tr("Oops!") }} />
      <View style={styles.container}>
        <Text style={styles.title}>{tr("This screen doesn’t exist.")}</Text>
        <Link href="/" style={styles.link}>
          <Text style={styles.linkText}>{tr("Go to home screen!")}</Text>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: "#0F172A" },
  title: { fontSize: 20, fontWeight: "bold", color: "#F8FAFC" },
  link: { marginTop: 15, paddingVertical: 15 },
  linkText: { fontSize: 14, color: "#F97316" },
});
