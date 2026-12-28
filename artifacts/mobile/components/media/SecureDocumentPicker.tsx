/**
 * Secure document / audio picker via the system document UI (no photo library).
 * Prefer for contracts, PDFs, and music audio — never for identity selfies.
 */
import { Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { uploadLocalFile } from "@/lib/mediaUpload";

export type SecurePickedDocument = {
  uri: string;
  name: string;
  mimeType: string;
  size?: number | null;
};

type Props = {
  token?: string | null;
  /** When set, uploads after pick and returns the remote URL via onUploaded. */
  onUploaded?: (url: string, meta: SecurePickedDocument) => void;
  /** Local-only pick (no upload) — e.g. music audio before publish. */
  onPicked?: (doc: SecurePickedDocument) => void;
  label?: string;
  helpText?: string;
  /** MIME types accepted by the system document picker. */
  mimeTypes?: string[];
  upload?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function SecureDocumentPicker({
  token,
  onUploaded,
  onPicked,
  label,
  helpText,
  mimeTypes = ["application/pdf", "image/*"],
  upload = false,
  style,
  testID,
}: Props) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: mimeTypes,
      multiple: false,
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const doc: SecurePickedDocument = {
      uri: asset.uri,
      name: asset.name || "document",
      mimeType: asset.mimeType || "application/octet-stream",
      size: asset.size,
    };
    setName(doc.name);
    onPicked?.(doc);

    if (!upload) return;
    if (!token) {
      setError(t("nativePhoto_signIn") || "Sign in to upload.");
      return;
    }
    setBusy(true);
    try {
      const up = await uploadLocalFile(doc.uri, {
        token,
        contentType: doc.mimeType,
        fileName: doc.name,
      });
      onUploaded?.(up.url, doc);
    } catch (e: any) {
      setError(e?.message || t("nativePhoto_uploadFailed") || "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.root, style]} testID={testID}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {helpText ? <Text style={styles.help}>{helpText}</Text> : null}
      <Pressable style={styles.btn} onPress={() => void pick()} disabled={busy}>
        {busy ? (
          <ActivityIndicator color="#287A55" />
        ) : (
          <Feather name="file-text" size={18} color="#287A55" />
        )}
        <Text style={styles.btnText}>
          {name || t("nativeDoc_choose") || "Choose document"}
        </Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 6 },
  label: { fontWeight: "800", color: "#0F172A", fontSize: 13 },
  help: { color: "#64748B", fontSize: 11, lineHeight: 15 },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(11,57,41,0.18)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
  },
  btnText: { flex: 1, color: "#0F172A", fontWeight: "700", fontSize: 13 },
  error: { color: "#b91c1c", fontSize: 12 },
});
