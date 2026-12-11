import AsyncStorage from "@react-native-async-storage/async-storage";
import type { WarehouseFormData } from "@/components/wholesale/WarehouseForm";

export function warehouseDraftKey(userId: number | string | undefined, slot: string): string {
  return `flexa_wholesale_warehouse_draft_v1:${userId || "anon"}:${slot}`;
}

export async function readWarehouseDraft(
  userId: number | string | undefined,
  slot: string,
): Promise<WarehouseFormData | null> {
  try {
    const raw = await AsyncStorage.getItem(warehouseDraftKey(userId, slot));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WarehouseFormData;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function writeWarehouseDraft(
  userId: number | string | undefined,
  slot: string,
  data: WarehouseFormData,
): Promise<void> {
  try {
    await AsyncStorage.setItem(warehouseDraftKey(userId, slot), JSON.stringify(data));
  } catch {
    // Draft persistence must not block the form.
  }
}

export async function clearWarehouseDraft(
  userId: number | string | undefined,
  slot: string,
): Promise<void> {
  try {
    await AsyncStorage.removeItem(warehouseDraftKey(userId, slot));
  } catch {
    // Ignore storage cleanup failures.
  }
}

export function warehouseDraftHasContent(draft: WarehouseFormData | null): boolean {
  if (!draft) return false;
  return Boolean(
    draft.name?.trim() ||
      draft.address?.trim() ||
      draft.email?.trim() ||
      draft.phone?.trim() ||
      draft.description?.trim() ||
      draft.postalCode?.trim() ||
      draft.logoUrl ||
      draft.coverImageUrl ||
      (Array.isArray(draft.photos) && draft.photos.length),
  );
}

export function isOfflineSaveError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? "");
  return /network request failed|failed to fetch|network error|offline|internet|timed out|timeout|econn|enotfound|eai_again|networkerror/i.test(
    message,
  );
}
