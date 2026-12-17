/**
 * Native photo/video pick helpers — library + optional camera.
 * Prefer system pickers; request only the permission needed for the chosen path.
 */
import { Alert, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";

export type PickedAsset = ImagePicker.ImagePickerAsset;

async function fromLibrary(opts: {
  mediaTypes?: ImagePicker.MediaType[];
  allowsMultipleSelection?: boolean;
  selectionLimit?: number;
  quality?: number;
  allowsEditing?: boolean;
  videoMaxDuration?: number;
}): Promise<PickedAsset[]> {
  const types = opts.mediaTypes ?? ["images"];
  const wantsVideo = types.includes("videos");
  // iOS + Android: request library access before opening the system picker.
  // Limited photo-library access can hide videos — ask for full access when needed.
  if (wantsVideo || Platform.OS === "ios") {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        "Permission needed",
        wantsVideo
          ? "Allow full photo library access to select a video (Photos → Flexa → Full Access)."
          : "Allow photo library access to continue.",
      );
      return [];
    }
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    // Prefer the modern MediaType array; Videos-only must not fall back to images.
    mediaTypes: wantsVideo && types.length === 1 ? ["videos"] : types,
    allowsMultipleSelection: opts.allowsMultipleSelection ?? false,
    // Single video: never pass a multi-photo selectionLimit (that opens “up to N photos”).
    selectionLimit: wantsVideo && !opts.allowsMultipleSelection
      ? 1
      : opts.selectionLimit,
    quality: opts.quality ?? 0.85,
    allowsEditing: opts.allowsEditing ?? false,
    ...(typeof opts.videoMaxDuration === "number"
      ? { videoMaxDuration: opts.videoMaxDuration }
      : wantsVideo
        ? { videoMaxDuration: 120 }
        : {}),
  });
  if (result.canceled || !result.assets?.length) return [];
  if (wantsVideo) {
    const videos = result.assets.filter(
      (a) =>
        (a.type && String(a.type).toLowerCase().includes("video")) ||
        (a.mimeType && String(a.mimeType).toLowerCase().startsWith("video/")) ||
        /\.(mp4|mov|m4v|webm)(\?|$)/i.test(a.uri || ""),
    );
    if (!videos.length) {
      Alert.alert(
        "Video required",
        "Please choose an MP4 or MOV video from your library (not a photo).",
      );
      return [];
    }
    return videos;
  }
  return result.assets;
}

async function fromCamera(opts: {
  mediaTypes?: ImagePicker.MediaType[];
  quality?: number;
  allowsEditing?: boolean;
  videoMaxDuration?: number;
}): Promise<PickedAsset[]> {
  const types = opts.mediaTypes ?? ["images"];
  const wantsVideo = types.includes("videos");
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert(
      "Permission needed",
      wantsVideo
        ? "Allow camera access to record a video."
        : "Allow camera access to take a photo.",
    );
    return [];
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: wantsVideo ? ["videos"] : types,
    quality: opts.quality ?? 0.85,
    allowsEditing: opts.allowsEditing ?? false,
    ...(wantsVideo
      ? {
          videoMaxDuration: opts.videoMaxDuration ?? 120,
          cameraType: ImagePicker.CameraType.back,
        }
      : {}),
  });
  if (result.canceled || !result.assets?.length) return [];
  return result.assets;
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

export async function pickVideosFromLibrary(opts?: {
  quality?: number;
  videoMaxDuration?: number;
}): Promise<PickedAsset[]> {
  return fromLibrary({
    mediaTypes: ["videos"],
    allowsMultipleSelection: false,
    selectionLimit: 1,
    quality: opts?.quality ?? 1,
    videoMaxDuration: opts?.videoMaxDuration ?? 120,
  });
}

/** Action sheet: record a new video or pick one MP4/MOV from the library. */
export async function pickOrRecordProductVideo(opts?: {
  quality?: number;
  videoMaxDuration?: number;
  title?: string;
}): Promise<PickedAsset[]> {
  const title = opts?.title ?? "Product video";
  const maxSec = opts?.videoMaxDuration ?? 120;
  const { ActionSheetIOS } = await import("react-native");
  if (Platform.OS === "ios") {
    return new Promise((resolve) => {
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
            }).then(resolve);
            return;
          }
          if (buttonIndex === 2) {
            void pickVideosFromLibrary({
              quality: opts?.quality,
              videoMaxDuration: maxSec,
            }).then(resolve);
            return;
          }
          resolve([]);
        },
      );
    });
  }
  return new Promise((resolve) => {
    Alert.alert(title, "Choose a source", [
      {
        text: "Record video",
        onPress: () => {
          void fromCamera({
            mediaTypes: ["videos"],
            quality: opts?.quality ?? 1,
            videoMaxDuration: maxSec,
          }).then(resolve);
        },
      },
      {
        text: "Choose from library",
        onPress: () => {
          void pickVideosFromLibrary({
            quality: opts?.quality,
            videoMaxDuration: maxSec,
          }).then(resolve);
        },
      },
      { text: "Cancel", style: "cancel", onPress: () => resolve([]) },
    ]);
  });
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
