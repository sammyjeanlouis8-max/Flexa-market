import { Stack } from "expo-router";
import { AutopartsGate } from "@/components/autoparts/AutopartsGate";

export default function AutopartsLayout() {
  return (
    <AutopartsGate>
      <Stack screenOptions={{ headerShown: false }} />
    </AutopartsGate>
  );
}
