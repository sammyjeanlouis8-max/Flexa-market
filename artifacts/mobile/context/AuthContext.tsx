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
  isRestricted?: boolean;
  restrictedUntil?: string | null;
  restrictionReason?: string | null;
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
  /** Swap in a new token for the same account, without signing out or resetting push. */
  replaceToken: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  token: null,
  user: null,
  isLoading: true,
  login: async () => {},
  replaceToken: async () => {},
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

  // Ignore a late bootstrap or /auth/me response from a previous session.
  const sessionVersion = useRef(0);

  const applyUser = useCallback((next: User | null) => {
    const elevated = next ? elevateOwnerUser(next) : null;
    setUser(elevated);
    setActivePushUser(elevated?.id ?? null);
    void cacheUser(elevated);
  }, []);

  const logout = useCallback(async () => {
    const current = tokenRef.current;
    const version = ++sessionVersion.current;
    tokenRef.current = null;
    setToken(null);
    applyUser(null);
    // Invalidate the saved session immediately. Push cleanup can need retries,
    // so give it the captured JWT without delaying local sign-out.
    await Promise.all([
      clearStoredToken(TOKEN_KEY),
      AsyncStorage.multiRemove([USER_CACHE_KEY, "flexamarket_admin_country"]).catch(() => {}),
      logoutRevenueCat().catch(() => {}),
      unregisterExpoPushToken(current).catch(() => {}),
    ]);
    if (version === sessionVersion.current) await clearLocalPushState().catch(() => {});
  }, [applyUser]);

  const fetchUser = useCallback(
    async (t: string) => {
      if (tokenRef.current !== t) return null;
      const version = sessionVersion.current;
      try {
        const res = await fetch(`${getBaseUrl()}/auth/me`, {
          headers: { Authorization: `Bearer ${t}` },
        });
        if (res.ok) {
          const data = (await res.json()) as User;
          if (version !== sessionVersion.current) return null;
          applyUser(data);
          void identifyRevenueCatUser(data.id).catch(() => {
            /* RevenueCat native mismatch must never block auth / OTA */
          });
          return data;
        }
        if (res.status === 401 && version === sessionVersion.current) {
          await logout();
        }
      } catch {
        // A transient network error must not destroy the stored session.
      }
      return null;
    },
    [applyUser, logout],
  );

  useEffect(() => {
    const version = sessionVersion.current;
    (async () => {
      try {
        const [stored, cached] = await Promise.all([
          getStoredToken(TOKEN_KEY),
          AsyncStorage.getItem(USER_CACHE_KEY),
        ]);
        if (stored && version === sessionVersion.current) {
          tokenRef.current = stored;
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
      const version = ++sessionVersion.current;
      const previous = tokenRef.current;
      const switching = previous !== newToken;
      if (switching) {
        tokenRef.current = null;
        setToken(null);
        applyUser(null);
      }
      // Do not let a cached profile from account A accompany account B's JWT.
      // Queue the storage operation before yielding to push cleanup or logout.
      await Promise.all([
        setStoredToken(TOKEN_KEY, newToken),
        previous && switching ? unregisterExpoPushToken(previous).catch(() => {}) : undefined,
      ]);
      if (version !== sessionVersion.current) return;
      if (previous && switching) await clearLocalPushState().catch(() => {});
      if (version !== sessionVersion.current) return;
      tokenRef.current = newToken;
      setToken(newToken);
      if (seedUser && typeof seedUser.id === "number") {
        applyUser(seedUser);
      }
      await fetchUser(newToken);
    },
    [applyUser, fetchUser],
  );

  const replaceToken = useCallback(async (newToken: string) => {
    const version = sessionVersion.current;
    if (!tokenRef.current) return;
    await setStoredToken(TOKEN_KEY, newToken);
    if (version !== sessionVersion.current) return;
    tokenRef.current = newToken;
    setToken(newToken);
  }, []);

  const refreshUser = useCallback(async () => {
    if (token) await fetchUser(token);
  }, [token, fetchUser]);

  return (
    <AuthContext.Provider value={{ token, user, isLoading, login, replaceToken, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
