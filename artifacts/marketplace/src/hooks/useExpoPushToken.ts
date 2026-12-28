import { useEffect, useRef } from "react";
import { useAuth } from "@/contexts/auth";

// Use relative path so it works on any domain (dev + prod).
const API_BASE = "";
const DEVICE_ID_KEY = "flexa_push_device_id_v1";
const LAST_EXPO_TOKEN_KEY = "flexa_push_last_expo_token_v1";
const LAST_APNS_TOKEN_KEY = "flexa_push_last_apns_token_v1";

function getAuthHeader(explicitToken?: string | null): Record<string, string> {
  try {
    const t = explicitToken ?? localStorage.getItem("flexamarket_token");
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

function newDeviceId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `fm-web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function getOrCreateWebDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const id = newDeviceId();
    localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return newDeviceId();
  }
}

async function registerToken(token: string, platform: string, jwt?: string | null) {
  try {
    const deviceId = getOrCreateWebDeviceId();
    const res = await fetch(`${API_BASE}/api/push/expo-token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(jwt),
      },
      body: JSON.stringify({ token, platform, deviceId }),
    });
    if (!res.ok) {
      console.warn("[expo-push] token registration failed:", res.status);
      return;
    }
    try {
      localStorage.setItem(LAST_EXPO_TOKEN_KEY, token);
    } catch {
      /* ignore */
    }
  } catch (err) {
    console.warn("[expo-push] network error:", err);
  }
}

/** Register a raw APNs device token sent by the native Swift iOS app. */
async function registerApnsToken(token: string, jwt?: string | null) {
  try {
    const deviceId = getOrCreateWebDeviceId();
    const res = await fetch(`${API_BASE}/api/push/apns-token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(jwt),
      },
      body: JSON.stringify({ token, deviceId }),
    });
    if (!res.ok) {
      console.warn("[apns] token registration failed:", res.status);
      beacon("apns-register-failed", String(res.status));
    } else {
      try {
        localStorage.setItem(LAST_APNS_TOKEN_KEY, token.toLowerCase());
      } catch {
        /* ignore */
      }
      beacon("apns-register-ok");
    }
  } catch (err) {
    console.warn("[apns] network error:", err);
  }
}

/**
 * Unregister Expo + APNs tokens for this install (logout / account switch).
 * Ownership is enforced server-side. Safe to call with a still-valid JWT.
 */
export async function unregisterMarketplacePush(
  jwt: string | null | undefined,
): Promise<void> {
  if (!jwt) return;
  let deviceId: string | null = null;
  let expoToken: string | null = null;
  let apnsToken: string | null = null;
  try {
    deviceId = localStorage.getItem(DEVICE_ID_KEY);
    expoToken = localStorage.getItem(LAST_EXPO_TOKEN_KEY);
    apnsToken = localStorage.getItem(LAST_APNS_TOKEN_KEY);
  } catch {
    /* ignore */
  }

  const tokens = [
    ...(expoToken ? [expoToken] : []),
    ...(apnsToken ? [`apns:${apnsToken}`] : []),
  ];
  const body: { token?: string; tokens?: string[]; deviceId?: string } = {};
  if (tokens[0]) body.token = tokens[0];
  if (tokens.length > 0) body.tokens = tokens;
  if (deviceId && deviceId.length >= 8) body.deviceId = deviceId;
  if (!body.token && !body.deviceId) return;

  try {
    await fetch(`${API_BASE}/api/push/expo-token`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(jwt),
      },
      body: JSON.stringify(body),
    });
  } catch {
    /* offline logout — next login upsert transfers via deviceId */
  }

  try {
    localStorage.removeItem(LAST_EXPO_TOKEN_KEY);
    localStorage.removeItem(LAST_APNS_TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Listens for an Expo push token sent by the native WebView wrapper.
 *
 * Registration is deferred until the user is authenticated and always
 * includes a stable install deviceId so account switches transfer ownership.
 */
function beacon(stage: string, detail?: string) {
  try {
    fetch(`${API_BASE}/api/push/apns-debug`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage, detail }),
    });
  } catch {
    /* ignore */
  }
}

export function useExpoPushToken() {
  const { user, token } = useAuth();
  const lastUserId = useRef<number | null>(null);

  useEffect(() => {
    if (!user || !token) {
      lastUserId.current = null;
      return;
    }

    // Account switch on the same browser/WebView install: drop previous
    // bindings before registering for the new user.
    if (lastUserId.current != null && lastUserId.current !== user.id) {
      // Previous JWT is already gone from localStorage; deviceId upsert on
      // register below retires the prior owner's rows for this install.
    }
    lastUserId.current = user.id;

    const handleToken = (pushToken: string, platform?: string) => {
      if (typeof pushToken !== "string" || !pushToken.startsWith("Expo")) return;
      void registerToken(pushToken, platform ?? "ios", token);
    };

    // APNs token handler — raw hex token from native Swift app
    const handleApnsToken = (apns: string) => {
      if (typeof apns !== "string" || !/^[0-9a-f]{32,}$/i.test(apns)) {
        beacon("apns-token-invalid", String(apns).slice(0, 20));
        return;
      }
      beacon("apns-token-received");
      void registerApnsToken(apns, token);
    };

    const w = window as any;

    // ── Expo push token (React Native / Expo managed) ──────────────────────
    if (typeof w.__expoPushToken === "string") {
      handleToken(w.__expoPushToken, w.__expoPushPlatform);
    }
    w.__onExpoPushToken = handleToken;

    // ── APNs token (native Swift app) ──────────────────────────────────────
    if (typeof w.__apnsToken === "string") {
      handleApnsToken(w.__apnsToken);
    }
    w.__onApnsToken = handleApnsToken;

    // Re-bind stored tokens after account switch / remount.
    try {
      const storedExpo = localStorage.getItem(LAST_EXPO_TOKEN_KEY);
      if (storedExpo?.startsWith("Expo")) {
        void registerToken(storedExpo, "ios", token);
      }
      const storedApns = localStorage.getItem(LAST_APNS_TOKEN_KEY);
      if (storedApns && /^[0-9a-f]{32,}$/i.test(storedApns)) {
        void registerApnsToken(storedApns, token);
      }
    } catch {
      /* ignore */
    }

    if (w.__iosWebView && w.__iosPushBridgeSafe && w.webkit?.messageHandlers?.requestPushPermission) {
      setTimeout(() => {
        try {
          beacon("bridge-posted");
          w.webkit.messageHandlers.requestPushPermission.postMessage({});
        } catch {
          /* ignore */
        }
      }, 3000);
    } else if (w.__iosWebView) {
      beacon(
        w.webkit?.messageHandlers?.requestPushPermission
          ? "bridge-skipped-old-build"
          : "bridge-missing-handler",
      );
    }

    const onMessage = (event: MessageEvent) => {
      try {
        const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (data?.type === "EXPO_PUSH_TOKEN" && typeof data.token === "string") {
          handleToken(data.token, data.platform ?? "ios");
        }
        if (data?.type === "APNS_TOKEN" && typeof data.token === "string") {
          handleApnsToken(data.token);
        }
      } catch {
        /* not our message */
      }
    };
    window.addEventListener("message", onMessage);

    return () => {
      w.__onExpoPushToken = undefined;
      w.__onApnsToken = undefined;
      window.removeEventListener("message", onMessage);
    };
  }, [user, token]);
}
