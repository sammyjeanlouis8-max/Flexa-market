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
}): Promise<PickedAsset[]> {
  if (Platform.OS === "ios" && opts.mediaTypes?.includes("videos")) {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Allow photo library access to continue.");
      return [];
    }
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: opts.mediaTypes ?? ["images"],
    allowsMultipleSelection: opts.allowsMultipleSelection ?? false,
    selectionLimit: opts.selectionLimit,
    quality: opts.quality ?? 0.85,
    allowsEditing: opts.allowsEditing,
  });
  if (result.canceled || !result.assets?.length) return [];
  return result.assets;
}

async function fromCamera(opts: {
  mediaTypes?: ImagePicker.MediaType[];
  quality?: number;
  allowsEditing?: boolean;
}): Promise<PickedAsset[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert("Permission needed", "Allow camera access to take a photo.");
    return [];
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: opts.mediaTypes ?? ["images"],
    quality: opts.quality ?? 0.85,
    allowsEditing: opts.allowsEditing,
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
}): Promise<PickedAsset[]> {
  return fromLibrary({
    mediaTypes: ["videos"],
    allowsMultipleSelection: false,
    quality: opts?.quality ?? 1,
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
