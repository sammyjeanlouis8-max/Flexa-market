import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React, { type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { adminSurface } from "@/lib/adminTheme";
import { controlLabel } from "@/lib/controlDesign";

type Icon = React.ComponentProps<typeof Feather>["name"];
export function useControlUI() {
  const { isDark } = useTheme();
  const { lang } = useLanguage();
  return {
    ...adminSurface(isDark),
    isDark,
    lang,
    green: isDark ? "#83E6B3" : "#086841",
    mint: isDark ? "#14392F" : "#E2F7EC",
    danger: isDark ? "#FFB4AD" : "#B42318",
    amber: isDark ? "#FDD383" : "#A65700",
    tr: (key: string, fallback?: string) => controlLabel(lang, key, fallback),
  };
}

export function TileIcon({ name, amber = false }: { name: Icon; amber?: boolean }) {
  const c = useControlUI();
  return (
    <View style={[s.icon, { backgroundColor: amber ? (c.isDark ? "#43321A" : "#FFF1D8") : c.mint }]}>
      <Feather name={name} size={20} color={amber ? c.amber : c.green} />
    </View>
  );
}

export function Heading({
  title,
  action,
  section,
  icon,
}: {
  title: string;
  action?: ReactNode;
  section?: boolean;
  icon?: Icon;
}) {
  const c = useControlUI();
  return (
    <View style={s.heading}>
      {icon && <TileIcon name={icon} />}
      <Text accessibilityRole="header" style={[s.title, section && s.section, { color: c.text }]}>
        {title}
      </Text>
      {action}
    </View>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
  submit,
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder: string;
  submit?: () => void;
}) {
  const c = useControlUI();
  return (
    <View style={[s.search, { backgroundColor: c.chip }]}>
      <Feather name="search" size={19} color={c.muted} />
      <TextInput
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={submit}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        style={[s.input, { color: c.text }]}
      />
      {!!value && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={c.tr("clear")}
          onPress={() => onChange("")}
          style={s.tap}
        >
          <Feather name="x" size={18} color={c.muted} />
        </Pressable>
      )}
    </View>
  );
}

export function Segments<T extends string>({
  choices,
  value,
  change,
  filled = false,
}: {
  choices: readonly T[];
  value: T;
  change: (v: T) => void;
  filled?: boolean;
}) {
  const c = useControlUI();
  return (
    <View style={[s.segments, { borderColor: c.border }, filled && [s.filled, { backgroundColor: c.chip }]]}>
      {choices.map((k) => {
        const active = value === k;
        return (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => change(k)}
            style={[s.segment, active && (filled ? s.selected : { borderBottomColor: c.green })]}
          >
            <Text
              style={[
                s.segmentLabel,
                { fontWeight: active ? "800" : "600", color: active ? (filled ? "#fff" : c.green) : c.muted },
              ]}
            >
              {c.tr(k)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Summary({
  label,
  value,
  left,
  right,
  extra,
  caption,
}: {
  label: string;
  value: string;
  left: [string, string];
  right: [string, string];
  extra?: ReactNode;
  caption?: string;
}) {
  return (
    <LinearGradient
      colors={["#0B704B", "#004733"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={s.summary}
    >
      <View style={s.line}>
        <View style={{ flex: 1 }}>
          <Text style={s.white}>{label}</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={s.amount}>
            {value}
          </Text>
          {caption && <Text style={s.caption}>{caption}</Text>}
        </View>
        {extra}
      </View>
      <View style={[s.line, s.split]}>
        {[left, right].map(([key, n], i) => (
          <View key={key} style={[{ flex: 1 }, i === 1 && s.divide]}>
            <Text style={s.white}>{key}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={s.metric}>
              {n}
            </Text>
          </View>
        ))}
      </View>
    </LinearGradient>
  );
}

export function ControlSheet({
  title,
  close,
  children,
  compact = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  compact?: boolean;
}) {
  const c = useControlUI();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {compact && (
          <Pressable accessibilityLabel={c.tr("close")} onPress={close} style={StyleSheet.absoluteFill} />
        )}
        <View
          accessibilityViewIsModal
          style={[{ backgroundColor: c.card }, compact ? s.compact : { flex: 1, paddingTop: insets.top }]}
        >
          <View style={[s.bar, { borderColor: c.border }]}>
            <Pressable
              style={s.tap}
              accessibilityRole="button"
              accessibilityLabel={c.tr("back")}
              onPress={close}
            >
              <Feather name={compact ? "x" : "chevron-left"} size={25} color={c.green} />
            </Pressable>
            <Text accessibilityRole="header" style={[s.sheetTitle, { color: c.text }]}>
              {title}
            </Text>
            <View style={{ width: 44 }} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[s.sheet, { paddingBottom: insets.bottom + 24 }]}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Blank({ message, icon = "inbox" }: { message: string; icon?: Icon }) {
  const c = useControlUI();
  return (
    <View style={[s.blank, { backgroundColor: c.card, borderColor: c.border }]}>
      <TileIcon name={icon} />
      <Text style={{ color: c.muted, fontSize: 15, lineHeight: 22, textAlign: "center" }}>{message}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { height: 36, width: 38, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  heading: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  title: { fontSize: 27, fontWeight: "800", letterSpacing: -0.8, flex: 1 },
  section: { fontSize: 20, letterSpacing: -0.4 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 14, borderRadius: 12 },
  input: { flex: 1, minWidth: 0, minHeight: 46, fontSize: 16, paddingVertical: 9, paddingRight: 8 },
  tap: { height: 44, width: 44, alignItems: "center", justifyContent: "center" },
  segments: { flexDirection: "row", borderBottomWidth: 1 },
  filled: { borderRadius: 12, padding: 3, borderWidth: 1 },
  segment: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 6,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  selected: { borderRadius: 9, backgroundColor: "#076541" },
  segmentLabel: { fontSize: 14, textAlign: "center" },
  summary: { borderRadius: 17, padding: 17, gap: 15 },
  white: { color: "#F0FFF6", fontSize: 15, fontWeight: "600" },
  amount: {
    color: "white",
    fontSize: 35,
    letterSpacing: -1,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
    marginTop: 4,
  },
  caption: { fontSize: 13, color: "#AFF6CE", marginTop: 4 },
  split: { paddingTop: 12, borderTopWidth: 1, borderColor: "#FFFFFF66" },
  divide: { paddingLeft: 18, borderLeftWidth: 1, borderColor: "#FFFFFF66" },
  metric: { fontWeight: "800", color: "#fff", fontSize: 23, marginTop: 4, fontVariant: ["tabular-nums"] },
  overlay: { flex: 1, backgroundColor: "#071A2466", justifyContent: "flex-end" },
  compact: { maxHeight: "80%", borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: "hidden" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitle: { flex: 1, textAlign: "center", fontWeight: "800", fontSize: 19 },
  sheet: { width: "100%", maxWidth: 720, alignSelf: "center", padding: 16, gap: 12 },
  blank: { borderWidth: 1, borderRadius: 16, padding: 24, gap: 12, alignItems: "center", marginTop: 8 },
});
