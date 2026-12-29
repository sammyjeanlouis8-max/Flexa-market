import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather, Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { FlexaControlShell } from "@/components/admin/FlexaControlShell";
import { Blank, Heading, SearchField, Segments, TileIcon, useControlUI } from "@/components/admin/ControlUI";
import { useAdminControl } from "@/context/AdminControlContext";
import { MORE_MODULES, moduleVisible } from "@/lib/adminModules";
import { ADMIN_MODULE_GROUPS } from "@/lib/adminTheme";
import { emptyHistory, filterModules, readHistory, type ModuleHistory } from "@/lib/controlDesign";
import { useMusicEnabled } from "@/lib/musicFeature";
import { useScreenText } from "@/hooks/useScreenText";

export default function AdminMore() {
  return (
    <FlexaControlShell activeTab="more">
      <ModuleDirectory />
    </FlexaControlShell>
  );
}

function ModuleDirectory() {
  const tr = useScreenText();
  const router = useRouter();
  const c = useControlUI();
  const musicOn = useMusicEnabled();
  const { role, can, isSuperAdmin, roleLabel, me } = useAdminControl();
  const modules = useMemo(
    () =>
      MORE_MODULES.filter((m) => moduleVisible(m, role, can, isSuperAdmin) && (m.slug !== "music" || musicOn)),
    [role, can, isSuperAdmin, musicOn],
  );
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState("all");
  const [history, setHistory] = useState<ModuleHistory>(emptyHistory);
  const key = me?.id ? "control:modules:" + me.id : null;
  const current = React.useRef(emptyHistory);
  const ready = React.useRef(Promise.resolve());
  React.useEffect(() => {
    if (!key) return;
    let live = true;
    ready.current = AsyncStorage.getItem(key)
      .then((raw) => {
        if (live) setHistory((current.current = readHistory(raw)));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key]);

  function save(slug: string, star: boolean) {
    if (!key) return;
    ready.current = ready.current
      .then(async () => {
        const { stars, visits } = current.current;
        const next = star
          ? { visits, stars: stars.includes(slug) ? stars.filter((id) => id !== slug) : [...stars, slug] }
          : { stars, visits: { ...visits, [slug]: (visits[slug] ?? 0) + 1 } };
        setHistory((current.current = next));
        await AsyncStorage.setItem(key, JSON.stringify(next));
      })
      .catch(() => {});
  }
  const grouped = useMemo(() => {
    const matches = filterModules(modules, c.lang, search, mode, history);
    if (mode !== "all") return matches.length ? [{ title: mode, rows: matches }] : [];
    const remaining = new Set(matches);
    const groups = ADMIN_MODULE_GROUPS.map((group) => {
      const rows = group.slugs.flatMap((slug) => matches.filter((m) => m.slug === slug && remaining.delete(m)));
      return { title: group.title, rows };
    }).filter((group) => group.rows.length);
    if (remaining.size) groups.push({ title: tr("Other"), rows: [...remaining] });
    return groups;
  }, [modules, c.lang, search, mode, history]);

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
      <Heading title={c.tr("modules")} />
      <SearchField value={search} onChange={setSearch} placeholder={c.tr("findModule")} />
      <Segments filled choices={["all", "recent", "favorites"]} value={mode} change={setMode} />
      {!grouped.length && <Blank message={c.tr(!search && mode === "favorites" ? "noStars" : "none")} />}
      {grouped.map((group) => (
        <View key={group.title}>
          <Heading section title={c.tr(group.title)} />
          <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            {group.rows.map((m, i) => {
              const starred = history.stars.includes(m.slug);
              const name = c.tr(m.slug, m.title);
              return (
                <View key={m.slug} style={[s.row, { borderColor: c.border }, i > 0 && s.divider]}>
                  <Pressable
                    testID="auto-more-2dc4c4b1"
                    accessibilityRole="button"
                    accessibilityLabel={name}
                    accessibilityHint={m.desc}
                    style={({ pressed }) => [s.main, pressed && { backgroundColor: c.mint }]}
                    onPress={() => {
                      save(m.slug, false);
                      router.push(m.href as any);
                    }}
                  >
                    <TileIcon name={m.icon} />
                    <Text style={[s.name, { color: c.text }]}>{name}</Text>
                    <Feather name="chevron-right" size={19} color={c.muted} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: starred }}
                    accessibilityLabel={c.tr("favorites") + " · " + name}
                    onPress={() => save(m.slug, true)}
                    style={s.star}
                  >
                    <Ionicons
                      name={starred ? "star" : "star-outline"}
                      size={20}
                      color={starred ? "#D98000" : c.muted}
                    />
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      ))}
      <Text style={{ color: c.muted, textAlign: "center" }}>
        {[roleLabel, me?.scopeLevel, modules.length].filter(Boolean).join(" · ")}
      </Text>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  page: { width: "100%", maxWidth: 820, alignSelf: "center", padding: 16, gap: 12, paddingBottom: 36 },
  card: { borderWidth: 1, borderRadius: 15, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center" },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  main: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minHeight: 57,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 12,
  },
  name: { flex: 1, fontSize: 16, fontWeight: "700", paddingRight: 38 },
  star: {
    position: "absolute",
    right: 32,
    width: 44,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
  },
});
