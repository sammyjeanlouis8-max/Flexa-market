import * as ImagePicker from "expo-image-picker";
import { uploadPickedPhoto, type NativePickedPhoto } from "./nativePhotoPicker";

export async function pickWarehouseImage(): Promise<NativePickedPhoto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    quality: 0.85,
  });

  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset?.uri) return null;
  return {
    localUri: asset.uri,
    mimeType: asset.mimeType || "image/jpeg",
    fileName: asset.fileName || `warehouse-${Date.now()}.jpg`,
    width: asset.width,
    height: asset.height,
  };
}

export async function pickWarehouseGallery(): Promise<NativePickedPhoto[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    selectionLimit: 12,
    quality: 0.85,
  });

  if (result.canceled) return [];
  return (result.assets || [])
    .filter((asset) => !!asset?.uri)
    .map((asset) => ({
      localUri: asset.uri,
      mimeType: asset.mimeType || "image/jpeg",
      fileName: asset.fileName || `warehouse-${Date.now()}.jpg`,
      width: asset.width,
      height: asset.height,
    }));
}

/** Pick + upload to Wasabi; never persist local file:// URIs. */
export async function uploadWarehouseMedia(
  token: string,
  type: "logo" | "cover" | "gallery",
): Promise<string[]> {
  const picked =
    type === "gallery" ? await pickWarehouseGallery() : await pickWarehouseImage().then((a) => (a ? [a] : []));
  if (!picked.length) return [];

  const urls: string[] = [];
  for (const asset of picked) {
    const uploaded = await uploadPickedPhoto(asset, { token });
    const url = String(uploaded?.url || "").trim();
    if (!/^https?:\/\//i.test(url) || /^(data:|blob:|file:)/i.test(url)) {
      throw new Error("UPLOAD_INVALID_URL");
    }
    urls.push(url);
  }
  return urls;
}
