import React from "react";
import { useRouter } from "expo-router";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";

import { APPLE_STANDARD_EULA } from "@/constants/legalContent";

const documents = [
  ["/legal/terms", "sub_terms"],
  ["/legal/privacy", "sub_privacy"],
  ["/legal/eula", "sub_license"],
] as const;

export function SubscriptionDisclosure({ onNavigate, storeName }: { onNavigate?: () => void; storeName?: string }) {
  const { t } = useLanguage();
  const router = useRouter();
  return (
    <View style={styles.section}>
      <Text style={[styles.note, !!storeName && styles.center]}>
        {storeName ? t("sub_monthlyTerms").replace("{{store}}", storeName) : t("sub_renewal")}
      </Text>
      <View style={[styles.links, !!storeName && styles.centerLinks]}>
        {documents.map(([href, label]) => (
          <Pressable
            key={href}
            accessibilityRole="link"
            style={styles.link}
            onPress={() => {
              if (Platform.OS === "ios" && href === "/legal/eula") {
                void Linking.openURL(APPLE_STANDARD_EULA).catch(() => {
                  onNavigate?.();
                  router.push(href);
                });
                return;
              }
              onNavigate?.();
              router.push(href);
            }}
          >
            <Text style={[styles.text, !!storeName && styles.footerLink]}>{Platform.OS === "ios" && href === "/legal/eula" ? "Apple EULA" : t(label)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: "center", fontSize: 13, lineHeight: 18 },
  centerLinks: { justifyContent: "center", columnGap: 14 },
  footerLink: { fontSize: 13 },
  section: { marginTop: 12 },
  note: { color: "#334155", fontSize: 14, lineHeight: 20 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 16 },
  link: { minHeight: 44, justifyContent: "center" },
  text: { color: "#146C43", fontWeight: "600", textDecorationLine: "underline" },
});
