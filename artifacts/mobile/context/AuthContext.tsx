import {
  clearRestaurantCart,
  clearPendingCheckout,
} from "@/lib/restaurantCart";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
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
    if (parsed && typeof parsed.id === "number")
      return elevateOwnerUser(parsed);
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

async function clearRestaurantSession() {
  await Promise.allSettled([clearRestaurantCart(), clearPendingCheckout()]);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const tokenRef = useRef<string | null>(null);

  const generation = useRef(0);
  // Commit each transition to storage in order, even if a push unregister is slow.
  const transitions = useRef(Promise.resolve());
  const transition = useCallback((work: () => Promise<void>) => {
    const task = transitions.current.then(work, work);
    transitions.current = task.catch(() => {});
    return task;
  }, []);

  const applyUser = useCallback((next: User | null) => {
    const elevated = next ? elevateOwnerUser(next) : null;
    setUser(elevated);
    setActivePushUser(elevated?.id ?? null);
    void cacheUser(elevated);
  }, []);

  const fetchUser = useCallback(
    async (t: string) => {
      const version = generation.current;
      const current = () =>
        version === generation.current && tokenRef.current === t;
      if (!current()) return null;
      try {
        const res = await fetch(`${getBaseUrl()}/auth/me`, {
          headers: { Authorization: `Bearer ${t}` },
        });
        if (res.ok) {
          const data = (await res.json()) as User;
          if (!current()) return null;
          applyUser(data);
          void identifyRevenueCatUser(data.id).catch(() => {
            /* RevenueCat native mismatch must never block auth / OTA */
          });
          return data;
        }
        if (res.status === 401 && current()) {
          ++generation.current;
          tokenRef.current = null;
          setToken(null);
          applyUser(null);
          await transition(async () => {
            await unregisterExpoPushToken(t).catch(() => {});
            await clearLocalPushState().catch(() => {});
            await clearRestaurantSession();
            await AsyncStorage.multiRemove([
              TOKEN_KEY,
              USER_CACHE_KEY,
              "flexamarket_admin_country",
            ]);
          });
        }
      } catch {
        // network error — keep token + cached user, retry later
      }
      return null;
    },
    [applyUser, transition],
  );

  useEffect(() => {
    (async () => {
      try {
        const [[, stored], [, cached]] = await AsyncStorage.multiGet([
          TOKEN_KEY,
          USER_CACHE_KEY,
        ]);
        if (stored && generation.current === 0) {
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
      const previous = tokenRef.current;
      const version = ++generation.current;
      tokenRef.current = newToken;
      if (previous !== newToken) {
        setToken(null);
        applyUser(null);
      }
      await transition(async () => {
        if (previous && previous !== newToken) {
          await unregisterExpoPushToken(previous).catch(() => {});
          await clearLocalPushState().catch(() => {});
          await clearRestaurantSession();
          await AsyncStorage.multiRemove([
            USER_CACHE_KEY,
            "flexamarket_admin_country",
          ]);
        }
        if (version === generation.current)
          await AsyncStorage.setItem(TOKEN_KEY, newToken);
      });
      if (version !== generation.current) return;
      setToken(newToken);
      if (seedUser && typeof seedUser.id === "number") applyUser(seedUser);
      await fetchUser(newToken);
    },
    [applyUser, fetchUser, transition],
  );

  const logout = useCallback(async () => {
    const current = tokenRef.current;
    ++generation.current;
    tokenRef.current = null;
    setToken(null);
    applyUser(null);
    await transition(async () => {
      await unregisterExpoPushToken(current).catch(() => {});
      await clearLocalPushState().catch(() => {});
      await logoutRevenueCat().catch(() => {});
      await clearRestaurantSession();
      await AsyncStorage.multiRemove([
        TOKEN_KEY,
        USER_CACHE_KEY,
        "flexamarket_admin_country",
      ]);
    });
  }, [applyUser, transition]);

  const refreshUser = useCallback(async () => {
    if (token) await fetchUser(token);
  }, [token, fetchUser]);

  return (
    <AuthContext.Provider
      value={{ token, user, isLoading, login, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
