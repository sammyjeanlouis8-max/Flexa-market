import { Pressable, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { MarketplaceDynamicForm } from "./MarketplaceDynamicForm";

const slugs = ["food", "beverages", "desserts", "combos", "breakfast", "sides"];
const labels: Record<string, string[]> = {
  en: ["Food", "Beverages", "Desserts", "Combos", "Breakfast", "Sides"],
  ht: ["Manje", "Bwason", "Desè", "Konbo", "Dejene", "Akonpayman"],
  fr: ["Plats", "Boissons", "Desserts", "Formules", "Petit déjeuner", "Accompagnements"],
  es: ["Platos", "Bebidas", "Postres", "Combos", "Desayuno", "Guarniciones"],
};

export function DishCategoryFields({ slug, select, values, onChange }: {
  slug: string;
  select: (slug: string) => void;
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
}) {
  const { lang } = useLanguage();
  return <>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 12 }}>
      {slugs.map((key, i) => (
        <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: key === slug }}
          onPress={() => { if (key !== slug) { select(key); onChange({}); } }}
          style={{ padding: 12, borderRadius: 20, backgroundColor: key === slug ? "#005942" : "#edf2f0" }}>
          <Text style={{ color: key === slug ? "white" : "#18342e" }}>{(labels[lang] ?? labels.en)[i]}</Text>
        </Pressable>
      ))}
    </View>
    {slug && !slugs.includes(slug) ? <Text>{slug}</Text> : <MarketplaceDynamicForm module="restaurant" purpose="menu_item" categorySlug={slug} values={values} onChange={onChange} />}
  </>;
}
