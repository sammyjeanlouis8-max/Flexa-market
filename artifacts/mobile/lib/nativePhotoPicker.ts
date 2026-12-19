/**
 * Shared native photo pick + compress + upload for all five modules.
 * Android: system Photo Picker (no READ_MEDIA_*). iOS: PHPicker / camera.
 * Never uses HTML file inputs. Never exposes Wasabi credentials.
 */
import { Alert, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { uploadLocalFile, type UploadProgress, type UploadResult } from "./mediaUpload";

export type NativePickedPhoto = {
  localUri: string;
  mimeType: string;
  fileName: string;
  width?: number;
  height?: number;
};

export type NativePhotoPickerCopy = {
  title?: string;
  gallery: string;
  camera: string;
  cancel: string;
  permPhotos: string;
  permCamera: string;
  /** Optional mic copy when recording video with audio. */
  permMic?: string;
};

const DEFAULT_COPY: NativePhotoPickerCopy = {
  title: "Add photo",
  gallery: "Choose from Photos",
  camera: "Take Photo",
  cancel: "Cancel",
  permPhotos: "Allow photo access to continue. You can also take a photo with the camera.",
  permCamera: "Camera access is required to take a photo.",
  permMic: "Microphone access is required only when recording a video with sound.",
};

const DEFAULT_VIDEO_COPY: NativePhotoPickerCopy = {
  title: "Add video",
  gallery: "Choose Video",
  camera: "Record Video",
  cancel: "Cancel",
  permPhotos: "Allow access so you can choose a video you selected with the system picker.",
  permCamera: "Camera access is required to record a short video.",
  permMic: "Microphone access is required only when recording a video with sound.",
};

export type PickPhotosOptions = {
  multiple?: boolean;
  selectionLimit?: number;
  allowsEditing?: boolean;
  aspect?: [number, number];
  quality?: number;
  /** Max edge length after compress (default 1600). */
  maxEdge?: number;
  copy?: Partial<NativePhotoPickerCopy>;
  /**
   * Identity / liveness: open the camera only — never the gallery.
   * Used so selfie verification cannot be bypassed with a library photo.
   */
  cameraOnly?: boolean;
  /**
   * Prefer front-facing camera (live selfie). Uses expo-image-picker CameraType —
   * no new native dependency / binary required.
   */
  frontCamera?: boolean;
  /** Prefer gallery without showing the action sheet. */
  galleryOnly?: boolean;
  /**
   * Mixed gallery (images + videos) — e.g. chat attachments.
   * Prefer `videoOnly` for dedicated video fields.
   */
  includeVideo?: boolean;
  /** Video field: system video picker / record video only (no still photos). */
  videoOnly?: boolean;
  /** Max recorded/picked video length in seconds (default 60). */
  videoMaxDuration?: number;
};

function guessName(uri: string, fallback: string): string {
  const base = uri.split("?")[0].split("/").pop() || fallback;
  return base.includes(".") ? base : `${fallback}.jpg`;
}

function mimeFromUri(uri: string, fallback = "image/jpeg"): string {
  const lower = uri.toLowerCase().split("?")[0];
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".heic") || lower.endsWith(".heif")) return "image/heic";
  if (lower.endsWith(".mp4") || lower.endsWith(".mov")) return "video/mp4";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return fallback;
}

/**
 * Compress + normalize orientation via manipulateAsync (saves JPEG).
 * HEIC / large PNGs become JPEG for stable Wasabi uploads.
 * Videos are returned as-is (no image compression).
 */
export async function preparePhotoForUpload(
  asset: ImagePicker.ImagePickerAsset,
  opts?: { maxEdge?: number; compress?: number },
): Promise<NativePickedPhoto> {
  const isVideo =
    asset.type === "video" ||
    String(asset.mimeType || "").startsWith("video/") ||
    /\.(mp4|mov|m4v)$/i.test(asset.uri);

  if (isVideo) {
    return {
      localUri: asset.uri,
      mimeType: asset.mimeType || mimeFromUri(asset.uri, "video/mp4"),
      fileName: guessName(asset.uri, "clip.mp4"),
      width: asset.width,
      height: asset.height,
    };
  }

  const maxEdge = opts?.maxEdge ?? 1600;
  const compress = opts?.compress ?? 0.78;
  const w = asset.width || 0;
  const h = asset.height || 0;
  const longest = Math.max(w, h);
  const actions: ImageManipulator.Action[] = [];
  if (longest > maxEdge && longest > 0) {
    if (w >= h) actions.push({ resize: { width: maxEdge } });
    else actions.push({ resize: { height: maxEdge } });
  }
  const result = await ImageManipulator.manipulateAsync(
    asset.uri,
    actions,
    {
      compress,
      format: ImageManipulator.SaveFormat.JPEG,
    },
  );
  return {
    localUri: result.uri,
    mimeType: "image/jpeg",
    fileName: guessName(result.uri, "photo").replace(/\.(heic|heif|png|webp)$/i, ".jpg"),
    width: result.width,
    height: result.height,
  };
}

/**
 * Android Photo Picker / iOS PHPicker do not need broad library permission for
 * ordinary image (and typically video) selection. Never request READ_MEDIA_* /
 * full library access on Android. On iOS, request library permission only when
 * video picking requires original-asset access and the OS still asks for it.
 */
async function ensureLibraryPermission(
  copy: NativePhotoPickerCopy,
  needsVideoAccess: boolean,
): Promise<boolean> {
  if (Platform.OS === "android") {
    // System Photo Picker — no READ_MEDIA_IMAGES / READ_MEDIA_VIDEO.
    return true;
  }
  if (Platform.OS === "ios" && needsVideoAccess) {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(copy.title || "Photos", copy.permPhotos);
      return false;
    }
  }
  return true;
}

async function ensureCameraPermission(
  copy: NativePhotoPickerCopy,
  opts?: { recordAudio?: boolean },
): Promise<boolean> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert(copy.title || "Camera", copy.permCamera);
    return false;
  }
  // Microphone is only for live video recording — never when choosing an existing video.
  if (opts?.recordAudio && Platform.OS === "ios") {
    const mic = await ImagePicker.getCameraPermissionsAsync();
    // Camera permission request does not cover mic; ImagePicker records with audio by default.
    // Soft-fail: recording may still work muted if mic is denied — surface a hint only.
    if (mic.status === "denied") {
      Alert.alert(copy.title || "Microphone", copy.permMic || DEFAULT_COPY.permMic!);
    }
  }
  return true;
}

function mediaTypesForPick(options: PickPhotosOptions): ("images" | "videos")[] {
  if (options.videoOnly) return ["videos"];
  if (options.includeVideo) return ["images", "videos"];
  return ["images"];
}

export async function pickFromGallery(
  options: PickPhotosOptions = {},
): Promise<NativePickedPhoto[]> {
  const isVideoField = !!options.videoOnly;
  const copy = {
    ...(isVideoField ? DEFAULT_VIDEO_COPY : DEFAULT_COPY),
    ...options.copy,
  };
  const needsVideo = !!options.includeVideo || isVideoField;
  if (!(await ensureLibraryPermission(copy, needsVideo))) return [];

  const multiple = !!options.multiple && !isVideoField && !options.includeVideo;
  const limit = Math.max(1, options.selectionLimit ?? (multiple ? 8 : 1));
  const maxDur = options.videoMaxDuration ?? 60;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: mediaTypesForPick(options),
    allowsMultipleSelection: multiple,
    selectionLimit: multiple ? limit : 1,
    quality: options.quality ?? 0.85,
    allowsEditing: !multiple && !!options.allowsEditing,
    aspect: options.aspect,
    exif: false,
    videoMaxDuration: needsVideo ? maxDur : undefined,
  });
  if (result.canceled || !result.assets?.length) return [];

  const prepared: NativePickedPhoto[] = [];
  const seen = new Set<string>();
  for (const asset of result.assets.slice(0, limit)) {
    const key = `${asset.assetId || ""}:${asset.uri}:${asset.fileSize || 0}`;
    if (seen.has(key)) continue;
    seen.add(key);
    prepared.push(await preparePhotoForUpload(asset, { maxEdge: options.maxEdge }));
  }
  return prepared;
}

export async function captureFromCamera(
  options: PickPhotosOptions = {},
): Promise<NativePickedPhoto[]> {
  const isVideoField = !!options.videoOnly || !!options.includeVideo;
  const copy = {
    ...(options.videoOnly ? DEFAULT_VIDEO_COPY : DEFAULT_COPY),
    ...options.copy,
  };
  if (!(await ensureCameraPermission(copy, { recordAudio: isVideoField && !!options.videoOnly }))) {
    return [];
  }

  const maxDur = options.videoMaxDuration ?? 60;
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: options.videoOnly || options.includeVideo ? ["videos"] : ["images"],
    quality: options.quality ?? 0.85,
    allowsEditing: !!options.allowsEditing && !options.videoOnly,
    aspect: options.aspect,
    exif: false,
    videoMaxDuration: options.videoOnly || options.includeVideo ? maxDur : undefined,
    // Live selfie / liveness — front camera when requested (OTA-safe).
    cameraType: options.frontCamera ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
  });
  if (result.canceled || !result.assets?.[0]) return [];
  return [await preparePhotoForUpload(result.assets[0], { maxEdge: options.maxEdge })];
}

// A native picker rejection must settle the menu promise as well as dismiss it.
function pickerFailed(): NativePickedPhoto[] {
  Alert.alert("Media unavailable", "Please try again or choose a different file.");
  return [];
}

/**
 * Shows Choose Photo / Take Photo / Cancel (or camera-only / gallery-only),
 * then returns prepared local photos (not uploaded).
 */
export function presentPhotoSourceMenu(
  options: PickPhotosOptions = {},
): Promise<NativePickedPhoto[]> {
  const copy = { ...DEFAULT_COPY, ...options.copy };

  if (options.cameraOnly) {
    return captureFromCamera({ ...options, includeVideo: false, videoOnly: false }).catch(pickerFailed);
  }
  if (options.galleryOnly) {
    return pickFromGallery({ ...options, includeVideo: false, videoOnly: false }).catch(pickerFailed);
  }

  return new Promise((resolve) => {
    Alert.alert(copy.title || "Add photo", undefined, [
      {
        text: copy.gallery,
        onPress: () => {
          void pickFromGallery({ ...options, includeVideo: false, videoOnly: false }).catch(pickerFailed).then(resolve);
        },
      },
      {
        text: copy.camera,
        onPress: () => {
          void captureFromCamera({ ...options, includeVideo: false, videoOnly: false }).catch(pickerFailed).then(resolve);
        },
      },
      {
        text: copy.cancel,
        style: "cancel",
        onPress: () => resolve([]),
      },
    ]);
  });
}

/**
 * Shows Choose Video / Record Video / Cancel for dedicated video fields.
 * Choosing an existing video does not request microphone access.
 */
export function presentVideoSourceMenu(
  options: PickPhotosOptions = {},
): Promise<NativePickedPhoto[]> {
  const copy = { ...DEFAULT_VIDEO_COPY, ...options.copy };
  const videoOpts: PickPhotosOptions = {
    ...options,
    videoOnly: true,
    includeVideo: false,
    multiple: false,
    selectionLimit: 1,
    copy,
  };

  if (options.cameraOnly) {
    return captureFromCamera(videoOpts).catch(pickerFailed);
  }
  if (options.galleryOnly) {
    return pickFromGallery(videoOpts).catch(pickerFailed);
  }

  return new Promise((resolve) => {
    Alert.alert(copy.title || "Add video", undefined, [
      {
        text: copy.gallery,
        onPress: () => {
          void pickFromGallery(videoOpts).catch(pickerFailed).then(resolve);
        },
      },
      {
        text: copy.camera,
        onPress: () => {
          void captureFromCamera(videoOpts).catch(pickerFailed).then(resolve);
        },
      },
      {
        text: copy.cancel,
        style: "cancel",
        onPress: () => resolve([]),
      },
    ]);
  });
}

export async function uploadPickedPhoto(
  photo: NativePickedPhoto,
  opts: {
    token: string;
    onProgress?: (p: UploadProgress) => void;
    signal?: AbortSignal;
    fileName?: string;
  },
): Promise<UploadResult> {
  return uploadLocalFile(photo.localUri, {
    token: opts.token,
    contentType: photo.mimeType || "image/jpeg",
    fileName: opts.fileName || photo.fileName || "photo.jpg",
    onProgress: opts.onProgress,
    signal: opts.signal,
    timeoutMs: 60_000,
  });
}

/**
 * Accept absolute http(s) image URLs and same-origin Wasabi proxy paths
 * (`/api/storage/...`). Reject data/blob/file — mirrors restaurant media sanitize.
 */
export function isHttpsImageUrl(url: string | null | undefined): boolean {
  const u = String(url || "").trim();
  if (!u) return false;
  if (/^(data:|blob:|file:)/i.test(u)) return false;
  if (/^https?:\/\//i.test(u)) return true;
  // Relative CDN / object-storage proxy used by restaurant & listing media
  if (/^\/api\/storage\//i.test(u)) return true;
  return false;
}

/** @deprecated alias — prefer isHttpsImageUrl (now accepts /api/storage too). */
export const isValidRemoteImageUrl = isHttpsImageUrl;

export { mimeFromUri };
