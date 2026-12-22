import AsyncStorage from "@react-native-async-storage/async-storage";
import { clearStoredToken, getStoredToken, setStoredToken } from "@/lib/secureToken";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { isOwnerSuperAdminEmail } from "@/lib/ownerEmails";
import { identifyRevenueCatUser, logoutRevenueCat } from "@/lib/revenueCat";
import {
  clearLocalPushState,
  setActivePushUser,
  unregisterExpoPushToken,
} from "@/lib/pushPrep";

import { getBaseUrl as resolveApiBaseUrl } from "@/lib/apiBase";

const TOKEN_KEY = "flexamarket_token";
const USER_CACHE_KEY = "flexamarket_user_cache";

export function getBaseUrl() {
  return resolveApiBaseUrl();
}

export interface User {
  id: number;
  name: string;
  email: string;
  country?: string;
  avatarUrl?: string;
  city?: string;
  location?: string;
  bio?: string;
  isPhoneVerified?: boolean;
  role?: string;
  phone?: string;
  /** When set, this account manages another wholesale seller’s store. */
  managedSellerId?: number | null;
  isAdmin?: boolean;
  isSuperAdmin?: boolean;
  isAdminSuspended?: boolean;
  adminSuspendedUntil?: string | null;
  adminScopeCountry?: string | null;
  adminScopeCountries?: string | null;
  adminScopeDepartment?: string | null;
  adminScopeCity?: string | null;
  kycStatus?: "not_submitted" | "pending" | "approved" | "rejected";
}

interface AuthContextType {
  token: string | null;
  user: User | null;
  isLoading: boolean;
  /** Apply session token; optional login payload user avoids a flash of empty roles. */
  login: (token: string, user?: User | null) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  token: null,
  user: null,
  isLoading: true,
  login: async () => {},
  logout: async () => {},
  refreshUser: async () => {},
});

async function cacheUser(user: User | null) {
  try {
    if (user) await AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    else await AsyncStorage.removeItem(USER_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

function parseCachedUser(raw: string | null): User | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as User;
    if (parsed && typeof parsed.id === "number") return elevateOwnerUser(parsed);
  } catch {
    /* ignore */
  }
  return null;
}

/** Ensure owner accounts always expose Super Admin flags for native ops UI. */
function elevateOwnerUser(user: User): User {
  if (!isOwnerSuperAdminEmail(user.email)) return user;
  return {
    ...user,
    isAdmin: true,
    isSuperAdmin: true,
    role: "superadmin",
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const tokenRef = useRef<string | null>(null);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const applyUser = useCallback((next: User | null) => {
    const elevated = next ? elevateOwnerUser(next) : null;
    setUser(elevated);
    setActivePushUser(elevated?.id ?? null);
    void cacheUser(elevated);
  }, []);

  const fetchUser = useCallback(
    async (t: string) => {
      try {
        const res = await fetch(`${getBaseUrl()}/auth/me`, {
          headers: { Authorization: `Bearer ${t}` },
        });
        if (res.ok) {
          const data = (await res.json()) as User;
          applyUser(data);
          void identifyRevenueCatUser(data.id).catch(() => {
            /* RevenueCat native mismatch must never block auth / OTA */
          });
          return data;
        }
        if (res.status === 401) {
          // Only a definitive invalid-token response may destroy the saved
          // session. Temporary server/proxy errors must leave the user signed in.
          // Best-effort push unregister before wiping the JWT.
          await unregisterExpoPushToken(t).catch(() => {});
          await clearLocalPushState().catch(() => {});
          await clearStoredToken(TOKEN_KEY);
          await AsyncStorage.removeItem(USER_CACHE_KEY);
          setToken(null);
          applyUser(null);
        }
      } catch {
        // network error — keep token + cached user, retry later
      }
      return null;
    },
    [applyUser],
  );

  useEffect(() => {
    (async () => {
      try {
        const [stored, cached] = await Promise.all([
          getStoredToken(TOKEN_KEY),
          AsyncStorage.getItem(USER_CACHE_KEY),
        ]);
        if (stored) {
          setToken(stored);
          const cachedUser = parseCachedUser(cached);
          if (cachedUser) {
            setUser(cachedUser);
            setActivePushUser(cachedUser.id);
          }
          await fetchUser(stored);
        }
      } catch {
        /* storage unavailable — proceed as logged-out */
      } finally {
        setIsLoading(false);
      }
    })();
  }, [fetchUser]);

  const login = useCallback(
    async (newToken: string, seedUser?: User | null) => {
      const previous = tokenRef.current;
      // Account switch: drop the previous account's device push binding first.
      if (previous && previous !== newToken) {
        await unregisterExpoPushToken(previous).catch(() => {});
        await clearLocalPushState().catch(() => {});
      }
      await setStoredToken(TOKEN_KEY, newToken);
      setToken(newToken);
      if (seedUser && typeof seedUser.id === "number") {
        applyUser(seedUser);
      }
      await fetchUser(newToken);
    },
    [applyUser, fetchUser],
  );

  const logout = useCallback(async () => {
    const current = tokenRef.current;
    // Unregister while JWT is still valid so ownership checks succeed.
    // Works offline: marks pending device transfer + clears local badges.
    await unregisterExpoPushToken(current).catch(() => {});
    await clearLocalPushState().catch(() => {});
    await logoutRevenueCat();
    await clearStoredToken(TOKEN_KEY);
    await AsyncStorage.multiRemove([USER_CACHE_KEY, "flexamarket_admin_country"]);
    setToken(null);
    applyUser(null);
  }, [applyUser]);

  const refreshUser = useCallback(async () => {
    if (token) await fetchUser(token);
  }, [token, fetchUser]);

  return (
    <AuthContext.Provider value={{ token, user, isLoading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
