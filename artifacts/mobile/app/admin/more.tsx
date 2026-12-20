import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { FlexaControlShell } from "@/components/admin/FlexaControlShell";
import { useAdminControl } from "@/context/AdminControlContext";
import { MORE_MODULES, moduleVisible } from "@/lib/adminModules";
import { ADMIN_MODULE_GROUPS, adminSurface } from "@/lib/adminTheme";
import { useMusicEnabled } from "@/lib/musicFeature";
import { useTheme } from "@/context/ThemeContext";

export default function AdminMore() {
  const router = useRouter();
  const { isDark } = useTheme();
  const surface = adminSurface(isDark);
  const musicOn = useMusicEnabled();
  const { role, can, isSuperAdmin, roleLabel, me } = useAdminControl();
  const modules = useMemo(
    () => MORE_MODULES.filter((m) => moduleVisible(m, role, can, isSuperAdmin) && (m.slug !== "music" || musicOn)),
    [role, can, isSuperAdmin, musicOn],
  );
  const [search, setSearch] = React.useState("");
  const grouped = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matches = modules.filter(m => (m.title + " " + m.desc).toLowerCase().includes(query));
    const used = new Set<string>();
    const sections = ADMIN_MODULE_GROUPS.map((group) => {
      const rows = matches.filter((m) => group.slugs.includes(m.slug));
      rows.forEach((m) => used.add(m.slug));
      return { title: group.title, rows };
    }).filter((group) => group.rows.length > 0);
    const rest = matches.filter((m) => !used.has(m.slug));
    if (rest.length) sections.push({ title: "Other", rows: rest });
    return sections;
  }, [modules, search]);

  return (
    <FlexaControlShell activeTab="more">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.pad} style={{ backgroundColor: surface.bg }}>
        <Text style={[styles.title, { color: surface.text }]}>Modules</Text>
        <Text style={[styles.sub, { color: surface.muted }]}>
          {roleLabel}
          {me?.scopeLevel && me.scopeLevel !== roleLabel ? ` · ${me.scopeLevel}` : ""}
          {` · ${modules.length} available`}
        </Text>
        <View style={[styles.search, { backgroundColor: surface.input, borderColor: surface.border }]}>
          <Feather name="search" size={18} color={surface.muted} />
          <TextInput accessibilityLabel="Search modules" placeholder="Search modules" value={search}
            onChangeText={setSearch} autoCapitalize="none" autoCorrect={false} placeholderTextColor={surface.muted}
            style={{ flex: 1, minHeight: 48, fontSize: 16, color: surface.text }} />
          {!!search && <Pressable hitSlop={2} accessibilityRole="button" accessibilityLabel="Clear search"
            onPress={() => setSearch("")} style={styles.clear}>
            <Feather name="x" size={18} color={surface.muted} />
          </Pressable>}
        </View>
        {!grouped.length && <Text style={{ color: surface.muted }}>No matching modules.</Text>}
        {grouped.map((group) => (
          <View key={group.title} style={styles.group}>
            <Text style={[styles.groupTitle, { color: surface.muted }]}>{group.title}</Text>
            {group.rows.map((m) => (
              <Pressable testID="auto-more-2dc4c4b1"
                key={m.slug}
                style={[styles.row, { backgroundColor: surface.card, borderColor: surface.border }]}
                onPress={() => router.push(m.href as any)}
              >
                <View style={[styles.icon, { backgroundColor: m.color }]}>
                  <Feather name={m.icon} size={18} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{m.title}</Text>
                  <Text style={[styles.desc, { color: surface.muted }]}>{m.desc}</Text>
                </View>
                <Feather name="chevron-right" size={18} color={surface.faint} />
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
    </FlexaControlShell>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 14, paddingLeft: 14 },
  clear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  pad: { width: "100%", maxWidth: 720, alignSelf: "center", padding: 16, paddingBottom: 40, gap: 8 },
  title: { fontSize: 22, fontWeight: "900", color: "#0F172A" },
  sub: { color: "#64748B", marginBottom: 8 },
  group: { gap: 8, marginTop: 8 },
  groupTitle: { fontSize: 12, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  desc: { fontSize: 13, lineHeight: 18, color: "#64748B", marginTop: 2 },
});
