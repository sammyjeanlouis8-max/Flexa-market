import { Feather } from "@expo/vector-icons";
import { catalogText } from "../../../../../lib/wholesale/catalog";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleTaxonomy";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleCategoriesScreen() {
  const { t, lang } = useLanguage();
  const copy = catalogText(lang);
  const router = useRouter();

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleCategories")}>
        <View style={styles.list}>
          {WHOLESALE_CATEGORIES.map((c) => (
            <Pressable
              key={c.slug}
              accessibilityRole="button"
              testID={`wholesale-category-${c.slug}`}
              style={styles.row}
              onPress={() => router.push(`/wholesale/categories/${encodeURIComponent(c.slug)}` as any)}
            >
              <Text style={styles.title}>{copy(c.slug)}</Text>
              <Feather name="chevron-right" size={18} color={T.accent} />
            </Pressable>
          ))}
        </View>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8, paddingBottom: 24 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 10,
  },
  title: { flex: 1, fontSize: 14, fontWeight: "700", color: T.ink },
});
