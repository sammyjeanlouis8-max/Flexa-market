/**
 * Expo push preparation for native Expo Router.
 *
 * Approach: expo-notifications → Expo push token → POST/DELETE /api/push/expo-token.
 * google-services.json remains configured via app.json for Android FCM (no secrets here).
 * Associates each install (deviceId) exclusively with the currently authenticated account.
 * Does NOT invent credentials or claim physical-device delivery success.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Alert, AppState, Platform } from "react-native";
import { getApiBase } from "./api";
import { musicEnabled } from "./musicFeature";
import { ALL_PUSH_CHANNEL_IDS, PUSH_CHANNELS } from "./pushChannels";
import {
  clearPendingUnregister,
  getOrCreatePushDeviceId,
  getPendingUnregister,
  getStoredExpoPushToken,
  markPendingUnregister,
  storeExpoPushToken,
} from "./pushDevice";

const EAS_PROJECT_ID = "45ba4fe9-5e46-42cc-aea4-7a15d9b45f7e";
const RETRY_DELAYS_MS = [800, 2000, 5000];
const REGISTRATION_RETRY_DELAYS_MS = [5000, 15000, 60000];

export type PushPrepStatus = {
  googleServicesFileConfigured: boolean;
  expoNotificationsInstalled: boolean;
  easProjectId: string;
  androidPackage: string;
  registrationAttempted: boolean;
  tokenRegistered: boolean;
  permissionStatus?: string;
  lastError?: string;
  deviceIdPresent: boolean;
};

let lastStatus: PushPrepStatus = {
  googleServicesFileConfigured: true,
  expoNotificationsInstalled: true,
  easProjectId: EAS_PROJECT_ID,
  androidPackage: "com.flexamarket.app",
  registrationAttempted: false,
  tokenRegistered: false,
  deviceIdPresent: false,
};

let handlerConfigured = false;
let tokenListenerAttached = false;
let foregroundListenerAttached = false;
let registrationRetryTimer: ReturnType<typeof setTimeout> | null = null;
let registrationRetryAttempt = 0;
let activeJwt: string | null = null;
let activeUserId: number | null = null;
let registerInFlight: Promise<string | null> | null = null;
let registrationEpoch = 0;
let lastConfirmedAt = 0;
const RENEW_AFTER_MS = 6 * 60 * 60 * 1000;
let registeringJwt: string | null = null;
let registeringPost: { jwt: string; promise: Promise<void> } | null = null;

/** Track every dispatched registration write independently of the active
 * account, which can be cleared by PushBootstrap before logout unregisters. */
async function trackRegistrationPost(jwt: string, post: () => Promise<void>): Promise<void> {
  const pending = { jwt, promise: post() };
  registeringPost = pending;
  try {
    await pending.promise;
  } finally {
    if (registeringPost === pending) registeringPost = null;
  }
}

export function getPushPrepStatus(): PushPrepStatus {
  return { ...lastStatus };
}

export function getConfiguredEasProjectId(): string {
  return EAS_PROJECT_ID;
}

/** Track which account currently owns this install's push registration. */
export function setActivePushUser(userId: number | null) {
  activeUserId = userId;
  if (userId === null) {
    activeJwt = null;
    registeringJwt = null;
    registrationEpoch++;
    clearRegistrationRetry();
    registrationRetryAttempt = 0;
  }
}

export function getActivePushUserId(): number | null {
  return activeUserId;
}

const PUSH_EXPLAINED_KEY = "flexa_push_permission_explained_v1";

async function explainPushPermissionBeforePrompt(): Promise<boolean> {
  try {
    if (await AsyncStorage.getItem(PUSH_EXPLAINED_KEY) === "1") return true;
  } catch {
    /* ask below */
  }
  const lang = await AsyncStorage.getItem("flexa_lang").catch(() => null);
  const copy = lang === "ht"
    ? {
        title: "Notifikasyon",
        body: "Flexa Market voye alèt pou nouvo mesaj, kòmand ak livrezon. Ou ka chanje sa pita nan Settings.",
        allow: "Kontinye",
        later: "Pita",
      }
    : lang === "fr"
      ? {
          title: "Notifications",
          body: "Flexa Market envoie des alertes pour les nouveaux messages, commandes et livraisons. Vous pourrez modifier ce choix plus tard dans Réglages.",
          allow: "Continuer",
          later: "Plus tard",
        }
      : {
          title: "Notifications",
          body: "Flexa Market sends alerts for new messages, orders, and deliveries. You can change this later in Settings.",
          allow: "Continue",
          later: "Not now",
        };
  const accepted = await new Promise<boolean>((resolve) => {
    Alert.alert(copy.title, copy.body, [
      { text: copy.later, style: "cancel", onPress: () => resolve(false) },
      { text: copy.allow, onPress: () => resolve(true) },
    ]);
  });
  if (accepted) {
    await AsyncStorage.setItem(PUSH_EXPLAINED_KEY, "1").catch(() => {});
  }
  return accepted;
}

function clearRegistrationRetry() {
  if (registrationRetryTimer !== null) {
    clearTimeout(registrationRetryTimer);
    registrationRetryTimer = null;
  }
}

function scheduleRegistrationRetry(jwt: string, epoch: number) {
  if (
    registrationRetryTimer !== null ||
    registrationRetryAttempt >= REGISTRATION_RETRY_DELAYS_MS.length ||
    AppState.currentState !== "active" ||
    lastStatus.permissionStatus !== "granted" ||
    lastStatus.tokenRegistered
  ) return;

  const delay = REGISTRATION_RETRY_DELAYS_MS[registrationRetryAttempt++];
  registrationRetryTimer = setTimeout(() => {
    registrationRetryTimer = null;
    if (activeJwt !== jwt || registrationEpoch !== epoch || AppState.currentState !== "active") return;
    void registerExpoPushToken(jwt, activeUserId);
  }, delay);
}

async function getExpoTokenWithTimeout(): Promise<Notifications.ExpoPushToken | null> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race<Notifications.ExpoPushToken | null>([
      Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID }),
      new Promise<null>((resolve) => { timeout = setTimeout(() => resolve(null), 30000); }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function withRetries<T>(
  label: string,
  fn: () => Promise<T>,
  isRetryable: (err: unknown) => boolean,
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= RETRY_DELAYS_MS.length; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i >= RETRY_DELAYS_MS.length || !isRetryable(err)) break;
      await sleep(RETRY_DELAYS_MS[i]);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`${label} failed`);
}

function isNetworkish(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /network|timeout|offline|failed to fetch|Network request failed|Token unregister failed \(5\d{2}\)/i.test(msg);
}

async function ensureAndroidChannels() {
  if (Platform.OS !== "android") return;
  const specs: Record<string, { name: string; importance: Notifications.AndroidImportance }> = {
    [PUSH_CHANNELS.MESSAGES]: {
      name: "Messages",
      importance: Notifications.AndroidImportance.MAX,
    },
    [PUSH_CHANNELS.ORDERS]: {
      name: "Orders",
      importance: Notifications.AndroidImportance.MAX,
    },
    [PUSH_CHANNELS.DEFAULT]: {
      name: "Flexa Market",
      importance: Notifications.AndroidImportance.HIGH,
    },
    [PUSH_CHANNELS.ADMIN]: {
      name: "Announcements",
      importance: Notifications.AndroidImportance.HIGH,
    },
    [PUSH_CHANNELS.TV]: {
      name: "Flexa TV",
      importance: Notifications.AndroidImportance.DEFAULT,
    },
    [PUSH_CHANNELS.SYSTEM]: {
      name: "System",
      importance: Notifications.AndroidImportance.DEFAULT,
    },
  };
  for (const id of ALL_PUSH_CHANNEL_IDS) {
    const spec = specs[id];
    await Notifications.setNotificationChannelAsync(id, {
      name: spec.name,
      importance: spec.importance,
      vibrationPattern: [0, 400, 200, 400],
      lightColor: "#F97316",
      sound: "default",
      showBadge: true,
    }).catch(() => {});
  }
}

function ensureHandler() {
  if (handlerConfigured) return;
  Notifications.setNotificationHandler({
    handleNotification: async ({ request: { content } }) => {
      const data = (content.data ?? {}) as Record<string, unknown>;
      // Defense in depth: never surface another account's private push while
      // this install is authenticated as a different user.
      const intended = data.intendedUserId ?? data.userId;
      if (
        intended != null &&
        (activeUserId == null || Number(intended) !== Number(activeUserId))
      ) {
        return {
          shouldShowAlert: false,
          shouldShowBanner: false,
          shouldShowList: false,
          shouldPlaySound: false,
          shouldSetBadge: false,
        };
      }
      // A chat body or sender name can contain "music" without being a music alert.
      const show =
        data.screen === "messages" ||
        musicEnabled() ||
        !/Flexa Music|\/music\b|^music/im.test(
          [data?.type, data?.screen, data?.url, data?.route, data?.deepLink, content.title, content.body].join(
            "\n",
          ),
        );
      return {
        shouldShowAlert: show,
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: show,
        shouldSetBadge: show,
      };
    },
  });
  handlerConfigured = true;
}

async function readIosApnsToken(): Promise<string | null> {
  if (Platform.OS !== "ios") return null;
  try {
    const result = await Notifications.getDevicePushTokenAsync();
    const raw = typeof result?.data === "string" ? result.data.trim().toLowerCase() : "";
    return /^[0-9a-f]{32,}$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

async function postApnsToken(jwt: string, token: string, deviceId: string): Promise<void> {
  const res = await fetch(`${getApiBase()}/push/apns-token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${jwt}`,
      Accept: "application/json",
    },
    body: JSON.stringify({ token, deviceId }),
  });
  if (!res.ok) {
    throw new Error(`APNs token save failed (${res.status})`);
  }
}

async function postToken(
  jwt: string,
  token: string,
  deviceId: string,
): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${getApiBase()}/push/expo-token`, {
      signal: controller.signal,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${jwt}`,
        Accept: "application/json",
      },
      body: JSON.stringify({
        token,
        platform: Platform.OS,
        deviceId,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `Token save failed (${res.status})${body ? `: ${body.slice(0, 80)}` : ""}`,
      );
    }
    const result = await res.json();
    if (result?.ok !== true) throw new Error("Push registration not confirmed");
  } catch (error) {
    if (controller.signal.aborted) throw new Error("Push registration timeout");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function deleteTokenOnServer(
  jwt: string,
  token: string | null,
  deviceId?: string | null,
  apnsToken?: string | null,
): Promise<void> {
  const tokens = [
    ...(token ? [token] : []),
    ...(apnsToken ? [`apns:${apnsToken}`] : []),
  ];
  const body: { token?: string; tokens?: string[]; deviceId?: string } = {};
  if (tokens[0]) body.token = tokens[0];
  if (tokens.length > 0) body.tokens = tokens;
  if (deviceId) body.deviceId = deviceId;
  if (!body.token && !body.deviceId) return;

  const res = await fetch(`${getApiBase()}/push/expo-token`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${jwt}`,
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });
  // 401/403: session already invalid — treat as cleaned up locally.
  if (res.status === 401 || res.status === 403) return;
  if (!res.ok && res.status !== 404) {
    throw new Error(`Token unregister failed (${res.status})`);
  }
}

/**
 * Clear delivered notifications, badge, and account-local push cache.
 * Always safe offline — does not require network.
 */
export async function clearLocalPushState(): Promise<void> {
  setActivePushUser(null);
  const epoch = registrationEpoch;
  try {
    await Notifications.dismissAllNotificationsAsync();
  } catch {
    /* ignore */
  }
  try {
    await Notifications.setBadgeCountAsync(0);
  } catch {
    /* ignore */
  }
  if (epoch !== registrationEpoch) return;
  lastStatus.tokenRegistered = false;
  await storeExpoPushToken(null);
}

/**
 * Register Expo push token for the signed-in user (with retries).
 * Atomically transfers this install's deviceId to the new account server-side.
 */
export async function registerExpoPushToken(
  jwt: string,
  userId?: number | null,
): Promise<string | null> {
  if (activeJwt !== jwt) {
    clearRegistrationRetry();
    registrationRetryAttempt = 0;
    lastStatus.tokenRegistered = false;
  }
  activeJwt = jwt;
  if (userId != null) activeUserId = userId;
  if (registerInFlight && registeringJwt === jwt) return registerInFlight;
  clearRegistrationRetry();
  // Serialize transfers so an older network response cannot reclaim this device.
  const previous = registerInFlight;
  const epoch = ++registrationEpoch;
  const current = () => activeJwt === jwt && epoch === registrationEpoch;
  registeringJwt = jwt;
  const task = (async () => {
    if (previous) await previous.catch(() => null);
    if (!current()) return null;
    lastStatus.registrationAttempted = true;
    lastStatus.lastError = undefined;

    if (!Device.isDevice) {
      lastStatus.lastError = "Physical device required for push tokens";
      return null;
    }

    try {
      ensureHandler();
      // Recovery must exist before requesting the first FCM/APNs token.
      attachTokenRefreshListener();
      await ensureAndroidChannels();
      const deviceId = await getOrCreatePushDeviceId();
      if (!current()) return null;
      lastStatus.deviceIdPresent = true;

      // If a previous logout was offline, this upsert still retires the
      // previous account's binding via deviceId — then clear the flag.
      await clearPendingUnregister().catch(() => {});

      const { status: existing, canAskAgain } = await Notifications.getPermissionsAsync();
      if (!current()) return null;
      let finalStatus = existing;
      if (existing !== "granted" && canAskAgain !== false) {
        const explained = await explainPushPermissionBeforePrompt();
        if (!current()) return null;
        if (!explained) {
          lastStatus.lastError = "Notification permission explanation declined";
          lastStatus.tokenRegistered = false;
          return null;
        }
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (!current()) return null;
      lastStatus.permissionStatus = finalStatus;
      if (finalStatus !== "granted") {
        lastStatus.lastError = "Notification permission not granted";
        lastStatus.tokenRegistered = false;
        return null;
      }

      const tokenResult = await getExpoTokenWithTimeout();
      if (!current()) return null;
      const token = tokenResult?.data ?? null;
      if (!token || !token.startsWith("Expo")) {
        lastStatus.lastError =
          "Expo push token unavailable (timeout or FCM not ready)";
        lastStatus.tokenRegistered = false;
        return null;
      }

      if (!current()) return null;
      await withRetries("register", async () => {
        if (!current()) return;
        await trackRegistrationPost(jwt, () => postToken(jwt, token, deviceId));
      }, isNetworkish);
      if (!current()) return null;
      await storeExpoPushToken(token);
      if (!current()) return null;
      // Bind the raw APNs token to this install too. Older iPhone rows were
      // saved without a device id, so logout-by-device left them delivering
      // pushes after the account signed out.
      const apnsToken = await readIosApnsToken();
      if (apnsToken && current()) {
        await trackRegistrationPost(jwt, () => postApnsToken(jwt, apnsToken, deviceId)).catch(() => {});
      }
      if (!current()) return null;
      lastConfirmedAt = Date.now();
      lastStatus.tokenRegistered = true;
      registrationRetryAttempt = 0;
      return token;
    } catch (e) {
      if (!current()) return null;
      lastStatus.lastError =
        e instanceof Error ? e.message : "Push registration failed";
      lastStatus.tokenRegistered = false;
      return null;
    }
  })();
  registerInFlight = task;
  try {
    return await task;
  } finally {
    if (registerInFlight === task) {
      registerInFlight = null;
      registeringJwt = null;
      if (current() && Device.isDevice) scheduleRegistrationRetry(jwt, epoch);
    }
  }
}

/**
 * Unregister this device's Expo token (logout / account switch).
 * Uses the still-valid JWT; ownership is enforced server-side.
 * Safe when offline: marks pending cleanup and always clears local state.
 */
export async function unregisterExpoPushToken(
  jwt: string | null | undefined,
): Promise<void> {
  const pendingPost = jwt && registeringPost?.jwt === jwt ? registeringPost.promise : null;
  if (activeJwt === jwt || !activeJwt) setActivePushUser(null);
  const epoch = registrationEpoch;
  // Snapshot credentials before any await. Logout clears local push state in
  // parallel, and a late read would otherwise miss the token.
  const tokenRead = getStoredExpoPushToken();
  const deviceRead = getOrCreatePushDeviceId().catch(() => null);
  const apnsRead = readIosApnsToken();
  // Finish an already dispatched POST before removing this account's binding.
  if (pendingPost) await pendingPost.catch(() => {});
  const token = await tokenRead;
  const deviceId = await deviceRead;
  const apnsToken = await apnsRead;

  if (jwt) {
    try {
      await withRetries(
        "unregister",
        () => deleteTokenOnServer(jwt, token, deviceId, apnsToken),
        isNetworkish,
      );
      await clearPendingUnregister();
    } catch (e) {
      lastStatus.lastError =
        e instanceof Error ? e.message : "Push unregister failed";
      // Offline / network failure: remember so next login transfer still works
      // via deviceId upsert, and a later signed-in session can retry DELETE.
      if (deviceId) {
        await markPendingUnregister({
          deviceId,
          token,
          at: Date.now(),
        }).catch(() => {});
      }
    }
  } else if (deviceId) {
    await markPendingUnregister({
      deviceId,
      token,
      at: Date.now(),
    }).catch(() => {});
  }

  if (!activeJwt && epoch === registrationEpoch) await clearLocalPushState();
}

/**
 * After login, if a previous offline logout left a pending flag, the
 * register upsert already transfers ownership. This helper exists so
 * callers can explicitly drain the flag without registering.
 */
export async function drainPendingUnregisterIfNeeded(): Promise<void> {
  const pending = await getPendingUnregister();
  if (!pending) return;
  // Without a JWT we cannot DELETE; deviceId upsert on register is the
  // authoritative transfer. Clear the flag once a new session starts.
  await clearPendingUnregister();
}

function attachTokenRefreshListener() {
  if (!foregroundListenerAttached) {
    AppState.addEventListener("change", (state) => {
      if (state !== "active" || !activeJwt || registerInFlight) return;
      const jwt = activeJwt;
      const epoch = registrationEpoch;
      // Return from Android Settings: recheck permission without prompting
      // again if the user has chosen to deny it.
      if (lastStatus.permissionStatus && lastStatus.permissionStatus !== "granted") {
        void Notifications.getPermissionsAsync().then(({ status }) => {
          if (activeJwt !== jwt || registrationEpoch !== epoch) return;
          if (status !== "granted") return;
          registrationRetryAttempt = 0;
          void registerExpoPushToken(jwt, activeUserId);
        }).catch(() => {});
      } else if (!lastStatus.tokenRegistered || Date.now() - lastConfirmedAt >= RENEW_AFTER_MS) {
        // A server-side token can expire while the app stays signed in.
        registrationRetryAttempt = 0;
        void registerExpoPushToken(jwt, activeUserId);
      }
    });
    foregroundListenerAttached = true;
  }

  if (!tokenListenerAttached) {
    Notifications.addPushTokenListener(() => {
      const jwt = activeJwt;
      if (!jwt || (lastStatus.permissionStatus && lastStatus.permissionStatus !== "granted")) return;
      void registerExpoPushToken(jwt, activeUserId);
    });
    tokenListenerAttached = true;
  }
}

/** Test helper — not used in production UI. */
export async function __resetPushPrepForTests() {
  lastStatus = {
    googleServicesFileConfigured: true,
    expoNotificationsInstalled: true,
    easProjectId: EAS_PROJECT_ID,
    androidPackage: "com.flexamarket.app",
    registrationAttempted: false,
    tokenRegistered: false,
    deviceIdPresent: false,
  };
  handlerConfigured = false;
  clearRegistrationRetry();
  registrationRetryAttempt = 0;
  activeJwt = null;
  activeUserId = null;
  registerInFlight = null;
  registeringJwt = null;
  registrationEpoch++;
  await AsyncStorage.multiRemove([
    "flexa_push_last_expo_token_v1",
    "flexa_push_pending_unregister_v1",
  ]).catch(() => {});
}
