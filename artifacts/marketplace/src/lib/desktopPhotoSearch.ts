import { openDesktopFilePicker } from "@/lib/desktopFilePicker";

interface ExistingSearchService {
  searchByImage(file: File): Promise<unknown>;
  scanBarcodeFromImage?(file: File): Promise<unknown>;
}

/** Desktop photo search — OS file picker only, never webcam. */
export async function desktopPhotoSearch(service: ExistingSearchService) {
  const files = await openDesktopFilePicker({
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 10,
  });
  if (!files.length) return null;
  return service.searchByImage(files[0]);
}

/** Desktop barcode / QR image upload — OS file picker only. */
export async function desktopBarcodeSearch(service: ExistingSearchService) {
  if (!service.scanBarcodeFromImage) {
    throw new Error("Barcode image scan is not available");
  }
  const files = await openDesktopFilePicker({
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 10,
  });
  if (!files.length) return null;
  return service.scanBarcodeFromImage(files[0]);
}
