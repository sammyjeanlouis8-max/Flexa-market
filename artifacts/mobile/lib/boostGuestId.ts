import AsyncStorage from "@react-native-async-storage/async-storage";

const BOOST_GUEST_ID_KEY = "flexamarket_boost_guest_id";

/** Stable anonymous viewer key for home promo rotation / impression pacing. */
export async function getOrCreateBoostGuestId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(BOOST_GUEST_ID_KEY);
    if (existing) return existing.slice(0, 80);
  } catch {
    /* ignore */
  }
  const id = `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  try {
    await AsyncStorage.setItem(BOOST_GUEST_ID_KEY, id);
  } catch {
    /* ignore */
  }
  return id.slice(0, 80);
}
