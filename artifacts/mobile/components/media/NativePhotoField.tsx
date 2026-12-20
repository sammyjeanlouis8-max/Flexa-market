import { resolveMediaUrl } from "@/lib/mediaUrl";
/**
 * Reusable native photo field: Gallery / Camera sheet, preview, replace/remove,
 * upload progress, retry. Used by Restaurant + Beauty owner forms.
 */
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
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
  presentPhotoSourceMenu,
  uploadPickedPhoto,
  type NativePhotoPickerCopy,
  type NativePickedPhoto,
} from "@/lib/nativePhotoPicker";

export type NativePhotoItem = {
  key: string;
  /** Remote Wasabi/CDN URL once uploaded */
  url?: string | null;
  localUri?: string | null;
  status: "pending" | "uploading" | "done" | "error";
  progress: number;
  error?: string | null;
};

type Props = {
  token: string | null | undefined;
  value: string[];
  onChange: (urls: string[]) => void;
  onUnfinishedChange?: (unfinished: boolean) => void;
  max?: number;
  required?: boolean;
  showError?: boolean;
  label?: string;
  helpText?: string;
  /** Override the dashed-tile CTA text (Add Photo / Add Logo / Add Cover Photo). */
  addLabel?: string;
  allowsEditing?: boolean;
  aspect?: [number, number];
  /** default = square thumb; circle = logo preview; wide = 16:9 cover preview */
  variant?: "default" | "circle" | "wide";
  multiple?: boolean;
  /** Compact add tile: camera icon only (no “Add photo” text). */
  iconOnly?: boolean;
  /** Selfie / liveness — camera only, never gallery. */
  cameraOnly?: boolean;
  /** Open the system photo library / PHPicker directly (no Take Photo sheet). */
  galleryOnly?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function NativePhotoField({
  token,
  value,
  onChange,
  onUnfinishedChange,
  max = 1,
  required = false,
  showError = false,
  label,
  helpText,
  addLabel,
  allowsEditing = false,
  aspect,
  variant = "default",
  multiple = false,
  iconOnly = false,
  cameraOnly = false,
  galleryOnly = false,
  style,
  testID,
}: Props) {
  const thumbStyle =
    variant === "circle"
      ? styles.thumbCircle
      : variant === "wide"
        ? styles.thumbWide
        : styles.thumbWrap;
  const addStyle =
    variant === "circle"
      ? styles.addCircle
      : variant === "wide"
        ? styles.addWide
        : styles.addThumb;
  const { t } = useLanguage();
  const [items, setItems] = useState<NativePhotoItem[]>(() =>
    (value || []).filter(Boolean).map((url) => ({
      key: uid(),
      url,
      status: "done" as const,
      progress: 100,
    })),
  );
  const aborts = useRef<Map<string, AbortController>>(new Map());

  // Keep previews in sync when the parent loads/clears remote URLs (e.g. settings fetch).
  // Do not clobber in-flight uploads.
  useEffect(() => {
    const remote = (value || []).filter(isHttpsImageUrl);
    const busy = items.some((i) => i.status === "uploading" || i.status === "pending" || i.status === "error");
    if (busy) return;
    const currentDone = items
      .filter((i) => i.status === "done" && isHttpsImageUrl(i.url))
      .map((i) => String(i.url));
    const same =
      remote.length === currentDone.length && remote.every((u, i) => u === currentDone[i]);
    if (same) return;
    setItems(
      remote.map((url) => ({
        key: uid(),
        url,
        status: "done" as const,
        progress: 100,
      })),
    );
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const unfinished = items.some((item) => item.status !== "done");
  useEffect(() => {
    onUnfinishedChange?.(unfinished);
  }, [unfinished, onUnfinishedChange]);

  const defaultAddLabel =
    addLabel ||
    (variant === "wide"
      ? t("nativePhoto_addCover") || "Add Cover Photo"
      : variant === "circle"
        ? t("nativePhoto_addLogo") || "Add Logo"
        : max > 1
          ? t("nativePhoto_addMany") || "Add Photos"
          : t("nativePhoto_add") || "Add Photo");

  const copy: Partial<NativePhotoPickerCopy> = useMemo(
    () => ({
      title: defaultAddLabel,
      gallery: t("nativePhoto_gallery") || "Choose from Photos",
      camera: t("nativePhoto_camera") || "Take Photo",
      cancel: t("nativePhoto_cancel") || "Cancel",
      permPhotos: t("nativePhoto_permPhotos") || "Allow photo access to continue.",
      permCamera: t("nativePhoto_permCamera") || "Camera access is required to take a photo.",
    }),
    [t, defaultAddLabel],
  );

  const doneUrls = items
    .filter((i) => i.status === "done" && isHttpsImageUrl(i.url))
    .map((i) => i.url!) as string[];

  const syncUrls = (next: NativePhotoItem[]) => {
    const urls = next
      .filter((i) => i.status === "done" && isHttpsImageUrl(i.url))
      .map((i) => String(i.url));
    // de-dupe
    const unique = Array.from(new Set(urls));
    onChange(unique);
  };

  const uploadOne = async (item: NativePhotoItem, photo: NativePickedPhoto) => {
    if (!token) {
      setItems((prev) =>
        prev.map((x) =>
          x.key === item.key
            ? { ...x, status: "error", error: t("nativePhoto_signIn") || "Sign in required" }
            : x,
        ),
      );
      return;
    }
    const ctrl = new AbortController();
    aborts.current.set(item.key, ctrl);
    setItems((prev) =>
      prev.map((x) =>
        x.key === item.key ? { ...x, status: "uploading", progress: 0, error: null, localUri: photo.localUri } : x,
      ),
    );
    try {
      const uploaded = await uploadPickedPhoto(photo, {
        token,
        signal: ctrl.signal,
        onProgress: (p) => {
          setItems((prev) =>
            prev.map((x) => (x.key === item.key ? { ...x, progress: p.percent } : x)),
          );
        },
      });
      setItems((prev) => {
        const next = prev.map((x) =>
          x.key === item.key
            ? { ...x, status: "done" as const, progress: 100, url: uploaded.url, error: null }
            : x,
        );
        syncUrls(next);
        return next;
      });
    } catch (e: any) {
      if (ctrl.signal.aborted) return;
      setItems((prev) =>
        prev.map((x) =>
          x.key === item.key
            ? {
                ...x,
                status: "error",
                error: e?.message || t("nativePhoto_uploadFailed") || "Upload failed",
              }
            : x,
        ),
      );
    } finally {
      aborts.current.delete(item.key);
    }
  };

  const addPhotos = async (replaceKey?: string) => {
    const remaining = replaceKey ? 1 : Math.max(0, max - items.length);
    if (remaining <= 0) return;
    const picked = await presentPhotoSourceMenu({
      multiple: !replaceKey && (multiple || max > 1),
      selectionLimit: remaining,
      allowsEditing: allowsEditing && max === 1,
      aspect,
      cameraOnly,
      galleryOnly: galleryOnly && !cameraOnly,
      copy,
    });
    if (!picked.length) return;

    if (replaceKey) {
      const photo = picked[0];
      const item = items.find((x) => x.key === replaceKey) || {
        key: replaceKey,
        status: "pending" as const,
        progress: 0,
        localUri: photo.localUri,
      };
      setItems((prev) =>
        prev.map((x) =>
          x.key === replaceKey
            ? { ...x, localUri: photo.localUri, status: "pending" as const, progress: 0, error: null }
            : x,
        ),
      );
      await uploadOne({ ...item, localUri: photo.localUri }, photo);
      return;
    }

    const fresh: NativePhotoItem[] = picked.map((p) => ({
      key: uid(),
      localUri: p.localUri,
      status: "pending" as const,
      progress: 0,
    }));
    setItems((prev) => [...prev, ...fresh].slice(0, max));
    for (let i = 0; i < picked.length; i++) {
      await uploadOne(fresh[i], picked[i]);
    }
  };

  const removeAt = (key: string) => {
    aborts.current.get(key)?.abort();
    aborts.current.delete(key);
    setItems((prev) => {
      const next = prev.filter((x) => x.key !== key);
      syncUrls(next);
      return next;
    });
  };

  const retry = async (item: NativePhotoItem) => {
    if (!item.localUri) {
      // Re-pick
      const picked = await presentPhotoSourceMenu({
        multiple: false,
        selectionLimit: 1,
        allowsEditing,
        aspect,
        cameraOnly,
        copy,
      });
      if (!picked[0]) return;
      await uploadOne(item, picked[0]);
      return;
    }
    await uploadOne(item, {
      localUri: item.localUri,
      mimeType: "image/jpeg",
      fileName: "retry.jpg",
    });
  };

  const invalid = required && showError && doneUrls.length < 1;
  const busy = items.some((i) => i.status === "uploading" || i.status === "pending");

  return (
    <View style={[styles.wrap, invalid && styles.wrapError, style]} testID={testID}>
      {label ? <Text style={[styles.label, invalid && styles.labelError]}>{label}</Text> : null}
      {helpText ? <Text style={styles.help}>{helpText}</Text> : null}
      {invalid ? (
        <Text style={styles.errorText}>
          {t("nativePhoto_required") || "At least one valid photo is required before publishing."}
        </Text>
      ) : null}

      <View style={styles.row}>
        {items.map((item) => {
          const isCircle = variant === "circle";
          const showInlineChange = item.status === "done" && max === 1 && !isCircle;
          return (
            <View
              key={item.key}
              style={isCircle ? styles.circleBlock : styles.thumbOuter}
            >
              <Pressable
                style={thumbStyle}
                onPress={() => {
                  if (item.status === "error") void retry(item);
                  else if (item.status === "done" && max === 1) void addPhotos(item.key);
                }}
                accessibilityLabel={t("nativePhoto_change") || "Change photo"}
              >
                <Image
                  source={{ uri: item.url?.startsWith("/api/storage/") ? resolveMediaUrl(item.url) : (item.url || item.localUri || undefined) }}
                  style={styles.thumb}
                  resizeMode="cover"
                />
                {item.status === "uploading" || item.status === "pending" ? (
                  <View style={styles.overlay}>
                    <ActivityIndicator color="#fff" />
                    <Text style={styles.pct}>{Math.round(item.progress)}%</Text>
                  </View>
                ) : null}
                {item.status === "error" ? (
                  <View style={styles.overlay}>
                    <Text style={styles.errMini}>{t("nativePhoto_failed") || "Failed"}</Text>
                    <Pressable onPress={() => void retry(item)} style={styles.retryBtn}>
                      <Text style={styles.retryText}>{t("nativePhoto_retry") || "Retry"}</Text>
                    </Pressable>
                  </View>
                ) : null}
                {showInlineChange ? (
                  <View style={styles.changeChip} pointerEvents="none">
                    <Text style={styles.changeChipText}>{t("nativePhoto_change") || "Change"}</Text>
                  </View>
                ) : null}
              </Pressable>

              {isCircle ? (
                <View style={styles.circleActions}>
                  {item.status === "done" && max === 1 ? (
                    <Pressable
                      style={styles.circleActionBtn}
                      onPress={() => void addPhotos(item.key)}
                      accessibilityLabel={t("nativePhoto_change") || "Change photo"}
                      testID={testID ? `${testID}-change` : undefined}
                    >
                      <Text style={styles.circleActionText}>
                        {t("nativePhoto_change") || "Change photo"}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={[styles.circleActionBtn, styles.circleRemoveBtn]}
                    onPress={() => removeAt(item.key)}
                    accessibilityLabel={t("nativePhoto_remove") || "Remove"}
                    testID={testID ? `${testID}-remove` : undefined}
                  >
                    <Text style={styles.circleRemoveText}>×</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  style={styles.removeTarget}
                  onPress={() => removeAt(item.key)}
                  accessibilityLabel={t("nativePhoto_remove") || "Remove"}
                >
                  <View style={styles.remove}><Text style={styles.removeText}>×</Text></View>
                </Pressable>
              )}
            </View>
          );
        })}

        {items.length < max ? (
          <Pressable
            style={[addStyle, invalid && styles.addThumbError, busy && { opacity: 0.7 }]}
            onPress={() => void addPhotos()}
            disabled={busy && max === 1}
            testID={testID ? `${testID}-add` : undefined}
            accessibilityRole="button"
            accessibilityLabel={label || copy.title}
          >
            {iconOnly ? (
              <Feather name="camera" size={24} color="#374151" />
            ) : (
              <>
                <Text style={styles.addPlus}>＋</Text>
                <Text style={styles.addLabel}>{defaultAddLabel}</Text>
              </>
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 12,
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "transparent",
  },
  wrapError: {
    borderColor: "#C62828",
    backgroundColor: "rgba(198,40,40,0.06)",
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 4,
    color: "#1A1A1A",
  },
  labelError: { color: "#C62828" },
  help: { fontSize: 12, color: "#6B7280", marginBottom: 8 },
  errorText: { fontSize: 12, color: "#C62828", fontWeight: "600", marginBottom: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "flex-start" },
  thumbOuter: {
    position: "relative",
    alignSelf: "flex-start",
  },
  circleBlock: {
    alignItems: "center",
    gap: 10,
    maxWidth: 220,
  },
  thumbWrap: {
    width: 92,
    height: 92,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#E5E7EB",
  },
  thumbCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    overflow: "hidden",
    backgroundColor: "#E5E7EB",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.08)",
  },
  thumbWide: {
    width: "100%",
    maxWidth: 320,
    aspectRatio: 16 / 9,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#E5E7EB",
  },
  thumb: { width: "100%", height: "100%" },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  pct: { color: "#fff", fontSize: 11, fontWeight: "700" },
  errMini: { color: "#fff", fontSize: 11, fontWeight: "700" },
  retryBtn: {
    marginTop: 2,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#fff",
  },
  retryText: { fontSize: 11, fontWeight: "800", color: "#111" },
  removeTarget: { position: "absolute", top: 0, right: 0, width: 48, height: 48, alignItems: "flex-end", padding: 4 },
  remove: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(0,0,0,0.72)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  removeText: { color: "#fff", fontSize: 16, fontWeight: "700", lineHeight: 18 },
  changeChip: {
    position: "absolute",
    left: 8,
    bottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  changeChipText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  circleActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  circleActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#111827",
    minHeight: 48,
    justifyContent: "center",
  },
  circleActionText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  circleRemoveBtn: {
    width: 48,
    paddingHorizontal: 0,
    alignItems: "center",
    backgroundColor: "#991B1B",
  },
  circleRemoveText: { color: "#fff", fontSize: 18, fontWeight: "800", lineHeight: 20 },
  addThumb: {
    width: 92,
    height: 92,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#9CA3AF",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    backgroundColor: "#F9FAFB",
  },
  addCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#9CA3AF",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    backgroundColor: "#F9FAFB",
  },
  addWide: {
    width: "100%",
    maxWidth: 320,
    aspectRatio: 16 / 9,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#9CA3AF",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    backgroundColor: "#F9FAFB",
  },
  addThumbError: { borderColor: "#C62828" },
  addPlus: { fontSize: 22, color: "#374151", fontWeight: "600" },
  addLabel: { fontSize: 10, fontWeight: "700", color: "#4B5563", textAlign: "center", paddingHorizontal: 4 },
});
