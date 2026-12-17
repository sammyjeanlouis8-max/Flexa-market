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
const COUNTRY_MANUAL_KEY = "flexamarket_marketplace_country_manual";
const DEFAULT_COUNTRY = "Haiti";
/** Persisted sentinel — Super Admin / global-country admin "All Countries". */
export const MARKETPLACE_ALL_COUNTRIES = "__ALL__";

const MOBILE_COUNTRY_ALIASES: Record<string, string> = {
  ht: "Haiti",
  hti: "Haiti",
  haiti: "Haiti",
  "haïti": "Haiti",
  ayiti: "Haiti",
  do: "Dominican Republic",
  dom: "Dominican Republic",
  "dominican republic": "Dominican Republic",
  "république dominicaine": "Dominican Republic",
  "republique dominicaine": "Dominican Republic",
  "república dominicana": "Dominican Republic",
  "republica dominicana": "Dominican Republic",
  us: "USA",
  usa: "USA",
  "united states": "USA",
  "united states of america": "USA",
  etazini: "USA",
  "estados unidos": "USA",
  ca: "Canada",
  mx: "Mexico",
  br: "Brazil",
  cl: "Chile",
  gb: "United Kingdom",
  uk: "United Kingdom",
  fr: "France",
  de: "Germany",
  es: "Spain",
  it: "Italy",
  jm: "Jamaica",
  pr: "Puerto Rico",
  tt: "Trinidad and Tobago",
};

export function canonicalizeMobileCountry(raw: string | null | undefined): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (trimmed === MARKETPLACE_ALL_COUNTRIES || trimmed.toLowerCase() === "all") {
    return MARKETPLACE_ALL_COUNTRIES;
  }
  return MOBILE_COUNTRY_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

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
  /** User or staff explicitly picked a storefront browsing country (never snapped back by profile). */
  const [manualOverride, setManualOverride] = useState(false);
  const [staffOverride, setStaffOverride] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [stored, storedManual] = await Promise.all([
          AsyncStorage.getItem(COUNTRY_KEY),
          AsyncStorage.getItem(COUNTRY_MANUAL_KEY),
        ]);
        if (!cancelled && stored) {
          const normalized = canonicalizeMobileCountry(stored) || DEFAULT_COUNTRY;
          setCountryState(normalized);
          if (
            storedManual === "1" ||
            isMarketplaceAllCountries(normalized) ||
            hasMinRole(user, "moderator")
          ) {
            setManualOverride(true);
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

  // Clamp __ALL__ if user lacks All Countries privilege; sync from registration country
  // ONLY before an explicit manual browsing choice was made.
  useEffect(() => {
    const canAll = canAdminSelectAllCountries(user);
    if (isMarketplaceAllCountries(country) && !canAll) {
      const fallback = canonicalizeMobileCountry(user?.country) || DEFAULT_COUNTRY;
      setCountryState(fallback);
      return;
    }
    if (!user?.country) return;
    if (hasMinRole(user, "moderator") && staffOverride) return;
    if (manualOverride) return;
    setCountryState(canonicalizeMobileCountry(user.country) || DEFAULT_COUNTRY);
  }, [user?.country, user, manualOverride, staffOverride, country]);

  const setCountry = useCallback(
    async (next: string) => {
      const raw = canonicalizeMobileCountry(next);
      const canAll = canAdminSelectAllCountries(user);
      const staff = hasMinRole(user, "moderator");
      const profileFallback = canonicalizeMobileCountry(user?.country) || DEFAULT_COUNTRY;
      const normalized =
        isMarketplaceAllCountries(raw) && canAll
          ? MARKETPLACE_ALL_COUNTRIES
          : isMarketplaceAllCountries(raw)
            ? profileFallback
            : raw || DEFAULT_COUNTRY;

      if (staff) setStaffOverride(true);
      setManualOverride(true);
      setCountryState(normalized);
      try {
        await AsyncStorage.setItem(COUNTRY_KEY, normalized);
        await AsyncStorage.setItem(COUNTRY_MANUAL_KEY, "1");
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
