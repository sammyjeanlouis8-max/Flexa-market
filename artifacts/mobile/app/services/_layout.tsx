import { Stack } from "expo-router";
import { GigFavoritesProvider } from "@/components/services/GigFavorites";
import { ServicesGate } from "@/components/services/ServicesGate";

export default function ServicesLayout() {
  return (
    <ServicesGate>
      <GigFavoritesProvider>
        <Stack screenOptions={{ headerShown: false }} />
      </GigFavoritesProvider>
    </ServicesGate>
  );
}
