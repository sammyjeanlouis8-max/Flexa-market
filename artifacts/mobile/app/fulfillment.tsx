import { useEffect, useMemo, useReducer } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  Switch,
  ScrollView,
  StyleSheet,
  Linking,
  ActivityIndicator,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { AppHeader } from "@/components/shell/AppHeader";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/request";
import { getApiBase } from "@/lib/api";
import { controller, label, parseCart } from "../../../lib/finance/fulfillment";
export default function Fulfillment() {
  const { user, token } = useAuth(),
    { lang } = useLanguage(),
    insets = useSafeAreaInsets(),
    router = useRouter();
  const { view, lines = "" } = useLocalSearchParams<{
    view?: string;
    lines?: string;
  }>();
  const [, update] = useReducer((x) => x + 1, 0);
  const admin =
    user?.role === "admin" || user?.role === "superadmin" || user?.isSuperAdmin;
  const mode = lines
    ? "checkout"
    : view === "admin" && admin
      ? "admin"
      : view === "settings"
        ? "settings"
        : "orders";
  const t = (s: string) => label(lang, s);
  const state = useMemo(
    () =>
      controller(
        mode,
        parseCart(lines),
        lang,
        (path, method = "GET", body) =>
          apiRequest("/fulfillment" + path, { method, body, token }),
        (url) => {
          void Linking.openURL(url);
        },
        update,
        user?.role === "superadmin" || !!user?.isSuperAdmin,
      ),
    [mode, lines, lang, token, user?.role, user?.isSuperAdmin],
  );
  useEffect(() => {
    if (token) void state.refresh();
  }, [state, token]);
  return (
    <View style={{ flex: 1, backgroundColor: "#f4f8f5" }}>
      <AppHeader title={t(mode)} showBack showBrand={false} showCart={false} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 16,
          gap: 14,
          paddingBottom: insets.bottom + 32,
        }}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {["orders", "settings", ...(admin ? ["admin"] : [])].map((m) => (
            <Pressable
              accessibilityRole="button"
              key={m}
              style={styles.soft}
              onPress={() =>
                router.push({ pathname: "/fulfillment", params: { view: m } })
              }
            >
              <Text style={styles.label}>{t(m)}</Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={state.refresh}
            style={styles.soft}
          >
            <Text style={styles.label}>{t("reload")}</Text>
          </Pressable>
        </View>
        {state.loading && <ActivityIndicator color="#146c43" />}
        {!token || state.error || state.notice ? (
          <Text accessibilityRole="alert" style={styles.label}>
            {!token ? t("unavailable") : state.error || state.notice}
          </Text>
        ) : null}
        {state.sections().map((section) => (
          <View key={section.key} style={styles.card}>
            <Text accessibilityRole="header" style={styles.heading}>
              {section.title}
            </Text>
            {section.fields.map((f) =>
              f.kind === "text" ? (
                <Text key={f.key} style={styles.text}>
                  {f.label}
                </Text>
              ) : f.kind === "input" ? (
                <View key={f.key}>
                  <Text style={styles.label}>{f.label}</Text>
                  <TextInput
                    editable={!state.loading}
                    accessibilityLabel={f.label}
                    style={styles.input}
                    value={String(f.value)}
                    onChangeText={(value) => f.set?.(value)}
                  />
                </View>
              ) : f.kind === "switch" ? (
                <View
                  key={f.key}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <Text style={[styles.text, { flex: 1 }]}>{f.label}</Text>
                  <Switch
                    disabled={state.loading}
                    accessibilityLabel={f.label}
                    value={!!f.value}
                    onValueChange={(value) => f.set?.(value)}
                  />
                </View>
              ) : (
                <Pressable
                  key={f.key}
                  disabled={state.loading}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !!f.value }}
                  style={
                    f.kind === "choice" && !f.value
                      ? styles.soft
                      : styles.button
                  }
                  onPress={
                    f.kind !== "photo"
                      ? f.press
                      : () =>
                          state.run(async () => {
                            if (
                              !(
                                await ImagePicker.requestCameraPermissionsAsync()
                              ).granted
                            )
                              throw Error();
                            const result = await ImagePicker.launchCameraAsync({
                              mediaTypes: ["images"],
                              quality: 0.75,
                              exif: false,
                            });
                            if (result.canceled) return;
                            const form = new FormData();
                            form.append("photo", {
                              uri: result.assets[0]!.uri,
                              name: "delivery.jpg",
                              type: "image/jpeg",
                            } as unknown as Blob);
                            form.append("version", String(f.upload!.version));
                            form.append("confirmed", "true");
                            const response = await fetch(
                              getApiBase() +
                                "/fulfillment/" +
                                f.upload!.id +
                                "/photo",
                              {
                                method: "POST",
                                headers: { Authorization: "Bearer " + token },
                                body: form,
                              },
                            );
                            if (!response.ok) throw Error();
                            setTimeout(() => void state.refresh(), 0);
                          })
                  }
                >
                  <Text
                    style={[
                      styles.label,
                      {
                        textAlign: "center",
                        color:
                          f.kind === "choice" && !f.value ? "#125839" : "white",
                      },
                    ]}
                  >
                    {f.label}
                  </Text>
                </Pressable>
              ),
            )}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    padding: 18,
    gap: 12,
    backgroundColor: "white",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#d6e5dd",
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  heading: { fontSize: 21, fontWeight: "800", color: "#123427" },
  text: { color: "#18382b", fontSize: 16, lineHeight: 23 },
  label: { color: "#124932", fontSize: 15, fontWeight: "600" },
  soft: {
    backgroundColor: "#dcf3e6",
    borderRadius: 12,
    padding: 14,
    minHeight: 48,
  },
  button: {
    backgroundColor: "#146c43",
    borderRadius: 12,
    padding: 14,
    minHeight: 48,
  },
  input: {
    borderColor: "#a6bdaf",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    minHeight: 48,
    fontSize: 16,
    color: "#142a22",
    marginTop: 6,
  },
});
