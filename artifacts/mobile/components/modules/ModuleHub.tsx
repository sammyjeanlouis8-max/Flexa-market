/**
 * Shared native module hub — browse + sell + message on real listing APIs.
 * Does not invent backend features (menus/appointments) that do not exist.
 */
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";

export type ModuleAction = {
  label: string;
  href?: string;
  params?: Record<string, string>;
  icon: keyof typeof Feather.glyphMap;
  primary?: boolean;
  testID?: string;
  onPress?: () => void;
};

type Props = {
  title: string;
  subtitle: string;
  testID: string;
  actions: ModuleAction[];
  notes?: string[];
};

export function ModuleHub({ title, subtitle, testID, actions, notes }: Props) {
  const router = useRouter();

  const go = (a: ModuleAction) => {
    if (a.onPress) {
      a.onPress();
      return;
    }
    if (!a.href) return;
    if (a.params) {
      router.push({ pathname: a.href as any, params: a.params });
    } else {
      router.push(a.href as any);
    }
  };

  return (
    <View style={styles.root} testID={testID}>
      <AppHeader title={title} showBack showBrand={false} />
      <ScrollView contentContainerStyle={styles.pad}>
        <View style={styles.hero}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.copy}>{subtitle}</Text>
        </View>
        {actions.map((a) => (
          <Pressable
            key={a.label}
            style={[styles.btn, a.primary ? styles.btnPrimary : styles.btnSecondary]}
            onPress={() => go(a)}
            testID={a.testID}
          >
            <Feather
              name={a.icon}
              size={18}
              color={a.primary ? "#FFFFFF" : colors.flexaGreen}
            />
            <Text style={[styles.btnText, a.primary && styles.btnTextPrimary]}>
              {a.label}
            </Text>
          </Pressable>
        ))}
        {notes?.length ? (
          <View style={styles.notes}>
            {notes.map((n) => (
              <Text key={n} style={styles.note}>
                • {n}
              </Text>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  pad: { padding: 20, gap: 10, paddingBottom: 40 },
  hero: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 18,
    gap: 8,
    marginBottom: 6,
  },
  title: { fontSize: 20, fontWeight: "800", color: "#0F172A" },
  copy: { fontSize: 14, lineHeight: 21, color: "#64748B" },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    paddingVertical: 14,
  },
  btnPrimary: { backgroundColor: colors.flexaGreen },
  btnSecondary: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  btnText: { fontWeight: "700", fontSize: 14, color: colors.flexaGreen },
  btnTextPrimary: { color: "#FFFFFF" },
  notes: { marginTop: 12, gap: 6 },
  note: { fontSize: 12, lineHeight: 18, color: "#94A3B8" },
});
