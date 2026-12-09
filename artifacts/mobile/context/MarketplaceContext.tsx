import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { canAdminSelectAllCountries } from "@/lib/adminCountryAccess";
import { hasMinRole } from "@/lib/adminAccess";
import { useAuth } from "./AuthContext";

const COUNTRY_KEY = "flexamarket_marketplace_country";
const DEFAULT_COUNTRY = "Haiti";
/** Persisted sentinel — Super Admin / global-country admin "All Countries". */
export const MARKETPLACE_ALL_COUNTRIES = "__ALL__";

export function isMarketplaceAllCountries(country: string | null | undefined): boolean {
  const v = String(country || "").trim();
  return !v || v === MARKETPLACE_ALL_COUNTRIES || v.toLowerCase() === "all";
}

type MarketplaceContextType = {
  country: string;
  /** True when Super Admin chose All Countries (no single-country filter). */
  isAllCountries: boolean;
  setCountry: (country: string) => Promise<void>;
  isReady: boolean;
};

const MarketplaceContext = createContext<MarketplaceContextType>({
  country: DEFAULT_COUNTRY,
  isAllCountries: false,
  setCountry: async () => {},
  isReady: false,
});

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [country, setCountryState] = useState(DEFAULT_COUNTRY);
  const [isReady, setIsReady] = useState(false);
  /** Staff may browse another market / All without profile country snapping back. */
  const [staffOverride, setStaffOverride] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(COUNTRY_KEY);
        if (!cancelled && stored) {
          setCountryState(stored);
          if (isMarketplaceAllCountries(stored) || stored !== DEFAULT_COUNTRY) {
            setStaffOverride(true);
          }
        }
      } catch {
        /* keep default */
      } finally {
        if (!cancelled) setIsReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Authenticated shoppers: profile country wins. Moderator+ can override for ops.
  useEffect(() => {
    if (!user?.country) return;
    if (hasMinRole(user, "moderator") && staffOverride) return;
    // Non-staff (or staff without an explicit browse pick) follow profile country.
    setCountryState(user.country);
  }, [user?.country, user, staffOverride]);

  const setCountry = useCallback(
    async (next: string) => {
      const raw = String(next || "").trim();
      const canAll = canAdminSelectAllCountries(user);
      const staff = hasMinRole(user, "moderator");
      const normalized =
        isMarketplaceAllCountries(raw) && canAll
          ? MARKETPLACE_ALL_COUNTRIES
          : isMarketplaceAllCountries(raw)
            ? DEFAULT_COUNTRY
            : raw || DEFAULT_COUNTRY;

      // Staff browse must latch before state write so the profile snap effect
      // cannot overwrite Dominican Republic / All Countries on the next render.
      if (staff) setStaffOverride(true);

      setCountryState(normalized);
      try {
        await AsyncStorage.setItem(COUNTRY_KEY, normalized);
      } catch {
        /* ignore */
      }
    },
    [user],
  );

  const isAllCountries = isMarketplaceAllCountries(country);

  const value = useMemo(
    () => ({ country, isAllCountries, setCountry, isReady }),
    [country, isAllCountries, setCountry, isReady],
  );

  return (
    <MarketplaceContext.Provider value={value}>
      {children}
    </MarketplaceContext.Provider>
  );
}

export function useMarketplace() {
  return useContext(MarketplaceContext);
}
