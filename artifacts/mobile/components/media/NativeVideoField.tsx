/**
 * Reusable native video field: Record Video / Choose Video sheet, preview,
 * replace/remove, upload progress, retry. Uses Android Photo Picker / iOS PHPicker.
 */
import { Feather } from "@expo/vector-icons";
import { Video, ResizeMode } from "expo-av";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import {
  isHttpsImageUrl,
  presentVideoSourceMenu,
  uploadPickedPhoto,
  type NativePhotoPickerCopy,
} from "@/lib/nativePhotoPicker";

type Props = {
  token: string | null | undefined;
  value: string | null;
  onChange: (url: string | null) => void;
  required?: boolean;
  showError?: boolean;
  label?: string;
  helpText?: string;
  /** Max recording/pick duration seconds (default 60). */
  maxDuration?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function NativeVideoField({
  token,
  value,
  onChange,
  required = false,
  showError = false,
  label,
  helpText,
  maxDuration = 60,
  style,
  testID,
}: Props) {
  const { t } = useLanguage();
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "uploading" | "done" | "error">(
    value ? "done" : "idle",
  );
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (value && isHttpsImageUrl(value)) {
      setStatus("done");
      setLocalUri(null);
    }
  }, [value]);

  const copy: Partial<NativePhotoPickerCopy> = {
    title: label || t("nativeVideo_add") || "Add video",
    gallery: t("nativeVideo_choose") || "Choose Video",
    camera: t("nativeVideo_record") || "Record Video",
    cancel: t("common_cancel") || "Cancel",
    permPhotos: t("nativeVideo_permPhotos") || "Allow access to choose a video.",
    permCamera: t("nativeVideo_permCamera") || "Camera access is required to record a video.",
    permMic: t("nativeVideo_permMic") || "Microphone is only needed when recording video with sound.",
  };

  async function pickAndUpload() {
    if (!token) {
      setError(t("nativePhoto_signIn") || "Sign in to upload media.");
      return;
    }
    const picked = await presentVideoSourceMenu({
      videoMaxDuration: maxDuration,
      copy,
    });
    if (!picked[0]) return;
    const photo = picked[0];
    setLocalUri(photo.localUri);
    setStatus("uploading");
    setProgress(0);
    setError(null);
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const up = await uploadPickedPhoto(photo, {
        token,
        signal: ac.signal,
        onProgress: (p) => setProgress(Math.min(1, Math.max(0, (p.percent || 0) / 100))),
        fileName: photo.fileName,
      });
      onChange(up.url);
      setStatus("done");
      setProgress(1);
      setLocalUri(null);
    } catch (e: any) {
      if (ac.signal.aborted) {
        setStatus(value ? "done" : "idle");
        return;
      }
      setStatus("error");
      setError(e?.message || t("nativePhoto_uploadFailed") || "Upload failed");
    }
  }

  function remove() {
    abortRef.current?.abort();
    onChange(null);
    setLocalUri(null);
    setStatus("idle");
    setProgress(0);
    setError(null);
  }

  const previewUri = localUri || value;
  const missing = required && showError && !value;
  const videoRef = useRef<Video>(null);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") void videoRef.current?.pauseAsync().catch(() => {});
    });
    return () => {
      sub.remove();
      void videoRef.current?.unloadAsync().catch(() => {});
    };
  }, [previewUri]);

  return (
    <View style={[styles.root, style]} testID={testID}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {helpText ? <Text style={styles.help}>{helpText}</Text> : null}

      {previewUri ? (
        <View style={styles.previewWrap}>
          <Video
            ref={videoRef}
            source={{ uri: previewUri }}
            style={styles.video}
            useNativeControls
            resizeMode={ResizeMode.CONTAIN}
            isLooping={false}
          />
          <View style={styles.actions}>
            {status === "uploading" ? (
              <>
                <ActivityIndicator color="#0B3929" />
                <Text style={styles.progress}>{Math.round(progress * 100)}%</Text>
                <Pressable onPress={() => abortRef.current?.abort()} hitSlop={8}>
                  <Text style={styles.link}>{t("common_cancel") || "Cancel"}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable style={styles.btn} onPress={() => void pickAndUpload()}>
                  <Feather name="refresh-cw" size={14} color="#0B3929" />
                  <Text style={styles.btnText}>{t("nativePhoto_change") || "Replace"}</Text>
                </Pressable>
                <Pressable style={styles.btnDanger} onPress={remove}>
                  <Feather name="trash-2" size={14} color="#b91c1c" />
                  <Text style={styles.btnDangerText}>{t("common_remove") || "Remove"}</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      ) : (
        <Pressable
          style={[styles.add, missing && styles.addError]}
          onPress={() => void pickAndUpload()}
          accessibilityRole="button"
        >
          <Feather name="video" size={22} color="#287A55" />
          <Text style={styles.addText}>{t("nativeVideo_add") || "Add video"}</Text>
          <Text style={styles.addSub}>
            {(t("nativeVideo_record") || "Record Video") +
              " · " +
              (t("nativeVideo_choose") || "Choose Video")}
          </Text>
        </Pressable>
      )}

      {status === "error" && error ? <Text style={styles.error}>{error}</Text> : null}
      {missing ? (
        <Text style={styles.error}>{t("nativeVideo_required") || "A video is required."}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 6 },
  label: { fontWeight: "800", color: "#0F172A", fontSize: 13 },
  help: { color: "#64748B", fontSize: 11, lineHeight: 15 },
  add: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(11,57,41,0.25)",
    borderRadius: 14,
    paddingVertical: 22,
    alignItems: "center",
    gap: 6,
    backgroundColor: "#F7FAF8",
  },
  addError: { borderColor: "#b91c1c" },
  addText: { fontWeight: "800", color: "#0F172A", fontSize: 13 },
  addSub: { color: "#64748B", fontSize: 11 },
  previewWrap: {
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(11,57,41,0.14)",
    backgroundColor: "#0F172A",
  },
  video: { width: "100%", height: 180 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    backgroundColor: "#FFFFFF",
  },
  progress: { fontVariant: ["tabular-nums"], color: "#64748B", fontSize: 12 },
  link: { color: "#287A55", fontWeight: "700", fontSize: 12 },
  btn: { flexDirection: "row", alignItems: "center", gap: 6 },
  btnText: { color: "#0B3929", fontWeight: "700", fontSize: 12 },
  btnDanger: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: "auto" },
  btnDangerText: { color: "#b91c1c", fontWeight: "700", fontSize: 12 },
  error: { color: "#b91c1c", fontSize: 12 },
});
