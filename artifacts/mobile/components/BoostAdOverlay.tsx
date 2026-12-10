/**
 * Optional cold-start promotional interstitial (home only).
 * Never hijacks navigation when the buyer returns from Wholesale / Beauty /
 * Restaurant / other modules via Market — that felt like a flash/jwet.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import * as Location from "expo-location";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchRandomBoostAd, resolvePromoVideoPoster } from "@/lib/videosApi";

const STORAGE_KEY = "flexamarket_boost_last_shown";
const AD_INTERVAL_MS = 5 * 60_000;

async function shouldShow(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return true;
    return Date.now() - Number(raw) >= AD_INTERVAL_MS;
  } catch {
    return true;
  }
}

async function markShown(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

function isHomePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  if (pathname.includes("videos/watch") || pathname.includes("auth/")) return false;
  return (
    pathname === "/"
    || pathname === "/index"
    || pathname.endsWith("/index")
    || pathname.includes("(tabs)")
  );
}

/** Optional live GPS for local Boost delivery — never invent place ids on device. */
async function readBoostGpsFix(): Promise<{
  gpsAllowed: boolean;
  lat?: number;
  lng?: number;
  accuracyM?: number;
  capturedAt?: number;
}> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== Location.PermissionStatus.GRANTED) {
      return { gpsAllowed: false };
    }
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return {
      gpsAllowed: true,
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyM: pos.coords.accuracy ?? undefined,
      capturedAt: pos.timestamp || Date.now(),
    };
  } catch {
    return { gpsAllowed: false };
  }
}

export function BoostAdOverlayHost() {
  const router = useRouter();
  const pathname = usePathname();
  const { token } = useAuth();
  const { country } = useMarketplace();
  const launched = useRef(false);
  const pathnameRef = useRef(pathname);
  const tokenRef = useRef(token);
  const countryRef = useRef(country);
  const routerRef = useRef(router);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  pathnameRef.current = pathname;
  tokenRef.current = token;
  countryRef.current = country;
  routerRef.current = router;

  useEffect(() => {
    let cancelled = false;

    const tryShow = async (reason: "cold" | "foreground") => {
      if (cancelled || launched.current) return;
      if (!isHomePath(pathnameRef.current)) return;
      if (!(await shouldShow())) return;
      try {
        const gps = await readBoostGpsFix();
        if (cancelled) return;
        if (!isHomePath(pathnameRef.current)) return;
        const ad = await fetchRandomBoostAd(
          {
            country: countryRef.current,
            videoOnly: true,
            gpsAllowed: gps.gpsAllowed,
            lat: gps.lat,
            lng: gps.lng,
            accuracyM: gps.accuracyM,
            capturedAt: gps.capturedAt,
          },
          { token: tokenRef.current },
        );
        if (cancelled || !ad?.boostVideoUrl) return;
        // Never open a black /videos/watch interstitial without a poster.
        const thumb =
          resolvePromoVideoPoster({
            thumbnailUrl: ad.thumbnail,
            boostImageUrl: ad.boostImageUrl,
            videoUrl: ad.boostVideoUrl,
          })
          || ad.thumbnail
          || ad.boostImageUrl
          || "";
        if (!thumb) return;
        if (!isHomePath(pathnameRef.current)) return;
        launched.current = true;
        await markShown();
        routerRef.current.push({
          pathname: "/videos/watch",
          params: {
            id: String(ad.id),
            videoUrl: ad.boostVideoUrl,
            title: ad.title,
            thumb,
            sellerId: ad.sellerId != null ? String(ad.sellerId) : "",
            isVideoOnly: ad.isVideoOnly ? "1" : "0",
            autoplay: "1",
            source: reason === "cold" ? "home_interstitial" : "home_foreground",
          },
        } as any);
      } catch {
        /* soft fail */
      }
    };

    // Schedule once per process — never on pathname changes (Market from modules).
    const t = setTimeout(() => void tryShow("cold"), 2500);
    const sub = AppState.addEventListener("change", (next) => {
      const prev = appStateRef.current;
      appStateRef.current = next;
      // True background → foreground only (not in-app module stack changes).
      if (prev.match(/inactive|background/) && next === "active") {
        launched.current = false;
        void tryShow("foreground");
      }
    });

    return () => {
      cancelled = true;
      clearTimeout(t);
      sub.remove();
    };
    // Intentionally empty: cold-start + background only. Pathname must NOT retrigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see comment above
  }, []);

  return null;
}
