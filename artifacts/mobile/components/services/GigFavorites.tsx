import React, { createContext, useContext, useState } from "react";
import { useAuth } from "@/context/AuthContext";

type Favorites = Record<number, boolean>;

const GigFavorites = createContext<{
  favorites: Favorites;
  toggleFavorite: (id: number) => void;
} | null>(null);

function SessionFavorites({ children }: React.PropsWithChildren) {
  const [favorites, setFavorites] = useState<Favorites>({});
  function toggleFavorite(id: number) {
    setFavorites((prev) => ({ ...prev, [id]: !prev[id] }));
  }
  return (
    <GigFavorites.Provider value={{ favorites, toggleFavorite }}>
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
