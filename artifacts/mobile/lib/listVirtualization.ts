/**
 * Shared FlatList virtualization defaults for large marketplace catalogs.
 * Tuned for Android memory pressure (Play 2027 Anonymous RSS + bitmap P90).
 */
import { Platform } from "react-native";

export const CATALOG_LIST_VIRTUALIZATION = {
  windowSize: 7,
  maxToRenderPerBatch: 8,
  initialNumToRender: 8,
  updateCellsBatchingPeriod: 50,
  removeClippedSubviews: Platform.OS === "android",
} as const;

export const DENSE_LIST_VIRTUALIZATION = {
  windowSize: 5,
  maxToRenderPerBatch: 6,
  initialNumToRender: 6,
  updateCellsBatchingPeriod: 50,
  removeClippedSubviews: Platform.OS === "android",
} as const;
