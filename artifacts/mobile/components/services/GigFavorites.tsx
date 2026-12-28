import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  fetchDigitalProviderFavorites,
  setDigitalProviderFavorite,
} from "@/lib/digitalServicesApi";

type Favorites = Record<number, boolean>;

const GigFavorites = createContext<{
  favorites: Favorites;
  toggleFavorite: (id: number) => void;
  providerFavorites: Favorites;
  toggleProviderFavorite: (id: number) => void;
} | null>(null);

function storageKey(userId: string | number | undefined, kind: "gigs" | "providers") {
  return `flexa_services_${kind}_fav_v1_${userId ?? "guest"}`;
}

async function loadMap(key: string): Promise<Favorites> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Favorites;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function SessionFavorites({ children }: React.PropsWithChildren) {
  const { user, token } = useAuth();
  const uid = user?.id;
  const [favorites, setFavorites] = useState<Favorites>({});
  const [providerFavorites, setProviderFavorites] = useState<Favorites>({});

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [gigs, providers] = await Promise.all([
        loadMap(storageKey(uid, "gigs")),
        loadMap(storageKey(uid, "providers")),
      ]);
      if (cancelled) return;
      setFavorites(gigs);
      setProviderFavorites(providers);
      if (!token || !uid) return;
      try {
        const ids = await fetchDigitalProviderFavorites({ token });
        if (cancelled || !ids.length) return;
        const map: Favorites = {};
        for (const id of ids) map[id] = true;
        setProviderFavorites(map);
        void AsyncStorage.setItem(storageKey(uid, "providers"), JSON.stringify(map));
      } catch {
        /* keep local */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, token]);

  function toggleFavorite(id: number) {
    setFavorites((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      void AsyncStorage.setItem(storageKey(uid, "gigs"), JSON.stringify(next));
      return next;
    });
  }

  function toggleProviderFavorite(id: number) {
    setProviderFavorites((prev) => {
      const nextVal = !prev[id];
      const next = { ...prev, [id]: nextVal };
      void AsyncStorage.setItem(storageKey(uid, "providers"), JSON.stringify(next));
      if (token) {
        void setDigitalProviderFavorite(id, nextVal, { token }).catch(() => {});
      }
      return next;
    });
  }

  return (
    <GigFavorites.Provider
      value={{ favorites, toggleFavorite, providerFavorites, toggleProviderFavorite }}
    >
      {children}
    </GigFavorites.Provider>
  );
}

export function GigFavoritesProvider({ children }: React.PropsWithChildren) {
  const { user } = useAuth();
  return <SessionFavorites key={user?.id ?? "guest"}>{children}</SessionFavorites>;
}

export function useGigFavorites() {
  const value = useContext(GigFavorites);
  if (!value) throw new Error("Missing GigFavoritesProvider");
  return value;
}
