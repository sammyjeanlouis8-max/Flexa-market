import { catalogText } from "../../../../../lib/wholesale/catalog";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useLanguage } from "@/context/LanguageContext";
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleTaxonomy";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleCategoriesScreen() {
  const { lang } = useLanguage();
  const copy = catalogText(lang);
  const router = useRouter();
  const categories = [{ slug: "all" }, ...WHOLESALE_CATEGORIES];
  return (
    <WholesaleGate>
      <WholesaleShell title={copy("categories")} showBack>
        <View style={styles.grid}>
          {categories.map(({slug}) => (
            <Pressable
              key={slug}
              testID={`wholesale-category-${slug}`}
              accessibilityRole="button"
              style={styles.row}
              onPress={() => router.push({ pathname: "/wholesale/search", params: { category: slug === "all" ? "" : slug } })}
            >
              <Feather name={slug === "all" ? "grid" : "package"} size={19} color={T.accent} />
              <Text style={styles.title}>{copy(slug)}</Text>
              <Feather name="chevron-right" size={16} color={T.accent} />
            </Pressable>
          ))}
        </View>
      </WholesaleShell>
    </WholesaleGate>
  );
}
const styles = StyleSheet.create({
  grid: { gap: 8, paddingBottom: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, padding: 12, backgroundColor: T.white, borderColor: T.line, borderWidth: 1, borderRadius: 12 },
  title: { flex: 1, fontSize: 15, fontWeight: "700", color: T.ink },
});
