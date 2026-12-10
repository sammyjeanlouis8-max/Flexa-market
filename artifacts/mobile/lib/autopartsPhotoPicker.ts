import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

/**
 * Auto Parts gallery selection uses the system photo picker.
 * Android Photo Picker and iOS PHPicker do not need broad library permission.
 * Web uses the browser file picker and must not open the camera automatically.
 */
export async function pickAutoPartsPhotos(multiple = false) {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: multiple,
    allowsEditing: false,
    quality: 0.85,
    ...(multiple ? { selectionLimit: 8 } : {}),
  });

  if (result.canceled) {
    return [];
  }

  return result.assets ?? [];
}

export async function captureAutoPartsPhoto() {
  if (Platform.OS === "web") {
    // Camera capture stays an explicit user action; callers invoke this only from a camera button.
  }
  const permission = await ImagePicker.requestCameraPermissionsAsync();

  if (!permission.granted) {
    throw new Error("CAMERA_PERMISSION_DENIED");
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    quality: 0.85,
  });

  return result.canceled ? [] : result.assets ?? [];
}
