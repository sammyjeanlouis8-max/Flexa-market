import { Stack } from "expo-router";
import { ServicesGate } from "@/components/services/ServicesGate";

export default function ServicesLayout() {
  return (
    <ServicesGate>
      <Stack screenOptions={{ headerShown: false }} />
    </ServicesGate>
  );
}
