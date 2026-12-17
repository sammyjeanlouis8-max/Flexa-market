/**
 * Native photo/video pick helpers — library + optional camera.
 * Prefer system pickers; request only the permission needed for the chosen path.
 * Never throw to callers — Sell "Add Video" must not crash the app.
 */
import { ActionSheetIOS, Alert, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";

export type PickedAsset = ImagePicker.ImagePickerAsset;

/** Product listing video duration window (seconds). */
export const PRODUCT_VIDEO_MIN_SECONDS = 9;
export const PRODUCT_VIDEO_MAX_SECONDS = 120;

function safeAlert(title: string, message: string) {
  // Store-review / unit adapters may stub react-native without Alert.
  if (typeof Alert?.alert === "function") {
    Alert.alert(title, message);
  }
}

function isVideoAsset(a: PickedAsset): boolean {
  return (
    (a.type && String(a.type).toLowerCase().includes("video")) ||
    (a.mimeType && String(a.mimeType).toLowerCase().startsWith("video/")) ||
    /\.(mp4|mov|m4v|webm)(\?|$)/i.test(a.uri || "")
  );
}

/** Normalize picker duration to seconds (some platforms report ms). */
export function assetDurationSeconds(asset: PickedAsset): number | null {
  if (asset.duration == null || !Number.isFinite(asset.duration)) return null;
  const d = Number(asset.duration);
  // Values > 1000 are almost certainly milliseconds for a ≤120s clip.
  if (d > 1000) return d / 1000;
  return d;
}

function cameraFacing(): ImagePicker.CameraType | undefined {
  const cam = (ImagePicker as { CameraType?: { back?: ImagePicker.CameraType } }).CameraType;
  return cam?.back;
}

async function fromLibrary(opts: {
  mediaTypes?: ImagePicker.MediaType[];
  allowsMultipleSelection?: boolean;
  selectionLimit?: number;
  quality?: number;
  allowsEditing?: boolean;
  videoMaxDuration?: number;
  /** When true, reject photo-only picks after the shared photo+video library opens. */
  requireVideo?: boolean;
}): Promise<PickedAsset[]> {
  try {
    const types = opts.mediaTypes ?? ["images"];
    const wantsVideo = types.includes("videos") || !!opts.requireVideo;
    // iOS video picks: request library access. Android / image-only: system picker
    // (no broad permission) — required for store review regression.
    if (Platform.OS === "ios" && wantsVideo) {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        safeAlert(
          "Permission needed",
          "Allow full photo library access to select a video (Photos → Flexa → Full Access).",
        );
        return [];
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: types,
      allowsMultipleSelection: opts.allowsMultipleSelection ?? false,
      selectionLimit:
        opts.selectionLimit ??
        (opts.allowsMultipleSelection ? undefined : 1),
      quality: opts.quality ?? 0.85,
      allowsEditing: opts.allowsEditing ?? false,
      // Always copy into app cache — ph:// / assets-library URIs crash expo-av.
      copyToCacheDirectory: true,
      ...(typeof opts.videoMaxDuration === "number"
        ? { videoMaxDuration: opts.videoMaxDuration }
        : wantsVideo
          ? { videoMaxDuration: PRODUCT_VIDEO_MAX_SECONDS }
          : {}),
    });
    if (result.canceled || !result.assets?.length) return [];
    if (opts.requireVideo) {
      const videos = result.assets.filter(isVideoAsset);
      if (!videos.length) {
        // Shared photo+video library may return a photo; do not crash in test stubs.
        safeAlert(
          "Video required",
          "Please choose a video from your library (MP4 or MOV), not a photo.",
        );
        return [];
      }
      return videos;
    }
    return result.assets;
  } catch (e) {
    safeAlert(
      "Could not open library",
      e instanceof Error ? e.message : "Please try again.",
    );
    return [];
  }
}

async function fromCamera(opts: {
  mediaTypes?: ImagePicker.MediaType[];
  quality?: number;
  allowsEditing?: boolean;
  videoMaxDuration?: number;
}): Promise<PickedAsset[]> {
  try {
    const types = opts.mediaTypes ?? ["images"];
    const wantsVideo = types.includes("videos");
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      safeAlert(
        "Permission needed",
        wantsVideo
          ? "Allow camera access to record a video."
          : "Allow camera access to take a photo.",
      );
      return [];
    }
    const facing = cameraFacing();
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: wantsVideo ? ["videos"] : types,
      quality: opts.quality ?? 0.85,
      allowsEditing: opts.allowsEditing ?? false,
      copyToCacheDirectory: true,
      ...(wantsVideo
        ? {
            videoMaxDuration: opts.videoMaxDuration ?? PRODUCT_VIDEO_MAX_SECONDS,
            ...(facing != null ? { cameraType: facing } : {}),
          }
        : {}),
    });
    if (result.canceled || !result.assets?.length) return [];
    return result.assets;
  } catch (e) {
    safeAlert(
      "Could not open camera",
      e instanceof Error ? e.message : "Please try again.",
    );
    return [];
  }
}

/** Prompt Library vs Camera, then return picked assets (may be empty). */
export function pickImagesWithSource(opts: {
  allowsMultipleSelection?: boolean;
  selectionLimit?: number;
  quality?: number;
  allowsEditing?: boolean;
  title?: string;
}): Promise<PickedAsset[]> {
  const title = opts.title ?? "Add photo";
  return new Promise((resolve) => {
    if (typeof Alert?.alert !== "function") {
      void fromLibrary({
        mediaTypes: ["images"],
        allowsMultipleSelection: opts.allowsMultipleSelection,
        selectionLimit: opts.selectionLimit,
        quality: opts.quality,
        allowsEditing: opts.allowsEditing,
      }).then(resolve);
      return;
    }
    Alert.alert(title, "Choose a source", [
      {
        text: "Photo library",
        onPress: () => {
          void fromLibrary({
            mediaTypes: ["images"],
            allowsMultipleSelection: opts.allowsMultipleSelection,
            selectionLimit: opts.selectionLimit,
            quality: opts.quality,
            allowsEditing: opts.allowsEditing,
          }).then(resolve);
        },
      },
      {
        text: "Camera",
        onPress: () => {
          void fromCamera({
            mediaTypes: ["images"],
            quality: opts.quality,
            allowsEditing: opts.allowsEditing,
          }).then(resolve);
        },
      },
      { text: "Cancel", style: "cancel", onPress: () => resolve([]) },
    ]);
  });
}

/**
 * Videos-only system library (same stable path as Boost Video).
 * Avoids mixed images+videos picker crashes on some iOS / Expo builds.
 */
export async function pickVideosFromLibrary(opts?: {
  quality?: number;
  videoMaxDuration?: number;
}): Promise<PickedAsset[]> {
  return fromLibrary({
    mediaTypes: ["videos"],
    allowsMultipleSelection: false,
    selectionLimit: 1,
    quality: opts?.quality ?? 1,
    videoMaxDuration: opts?.videoMaxDuration ?? PRODUCT_VIDEO_MAX_SECONDS,
    requireVideo: true,
  });
}

/** Action sheet: record a new video or pick from the shared photo/video library. */
export async function pickOrRecordProductVideo(opts?: {
  quality?: number;
  videoMaxDuration?: number;
  title?: string;
}): Promise<PickedAsset[]> {
  const title = opts?.title ?? "Product video";
  const maxSec = opts?.videoMaxDuration ?? PRODUCT_VIDEO_MAX_SECONDS;

  try {
    if (Platform.OS === "ios" && typeof ActionSheetIOS?.showActionSheetWithOptions === "function") {
      return await new Promise((resolve) => {
        ActionSheetIOS.showActionSheetWithOptions(
          {
            options: ["Cancel", "Record video", "Choose from library"],
            cancelButtonIndex: 0,
            userInterfaceStyle: "light",
            title,
          },
          (buttonIndex) => {
            if (buttonIndex === 1) {
              void fromCamera({
                mediaTypes: ["videos"],
                quality: opts?.quality ?? 1,
                videoMaxDuration: maxSec,
              }).then(resolve, () => resolve([]));
              return;
            }
            if (buttonIndex === 2) {
              void pickVideosFromLibrary({
                quality: opts?.quality,
                videoMaxDuration: maxSec,
              }).then(resolve, () => resolve([]));
              return;
            }
            resolve([]);
          },
        );
      });
    }

    if (typeof Alert?.alert !== "function") {
      return pickVideosFromLibrary({
        quality: opts?.quality,
        videoMaxDuration: maxSec,
      });
    }

    return await new Promise((resolve) => {
      Alert.alert(title, "Choose a source", [
        {
          text: "Record video",
          onPress: () => {
            void fromCamera({
              mediaTypes: ["videos"],
              quality: opts?.quality ?? 1,
              videoMaxDuration: maxSec,
            }).then(resolve, () => resolve([]));
          },
        },
        {
          text: "Choose from library",
          onPress: () => {
            void pickVideosFromLibrary({
              quality: opts?.quality,
              videoMaxDuration: maxSec,
            }).then(resolve, () => resolve([]));
          },
        },
        { text: "Cancel", style: "cancel", onPress: () => resolve([]) },
      ]);
    });
  } catch (e) {
    safeAlert(
      "Could not add video",
      e instanceof Error ? e.message : "Please try again.",
    );
    return [];
  }
}

/** Open the native photo/video library directly (no Alert chooser). */
export async function pickFromLibrary(opts?: {
  mediaTypes?: ImagePicker.MediaType[];
  allowsMultipleSelection?: boolean;
  quality?: number;
}): Promise<PickedAsset[]> {
  return fromLibrary({
    mediaTypes: opts?.mediaTypes ?? ["images", "videos"],
    allowsMultipleSelection: opts?.allowsMultipleSelection ?? false,
    quality: opts?.quality ?? 0.85,
  });
}

/** Open the native camera directly (photo by default). */
export async function pickFromCamera(opts?: {
  mediaTypes?: ImagePicker.MediaType[];
  quality?: number;
}): Promise<PickedAsset[]> {
  return fromCamera({
    mediaTypes: opts?.mediaTypes ?? ["images"],
    quality: opts?.quality ?? 0.85,
  });
}
