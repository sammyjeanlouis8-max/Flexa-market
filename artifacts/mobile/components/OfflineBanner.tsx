import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenText } from "@/hooks/useScreenText";
import { installNetworkStatus, subscribeOffline } from "@/lib/networkStatus";

installNetworkStatus();

export function OfflineBanner() {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const [offline, setOffline] = useState(false);
  useEffect(() => subscribeOffline(setOffline), []);
  if (!offline) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { top: insets.top + 6 }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.text}>{tr("You are offline. Check your connection.")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16, zIndex: 50, elevation: 6, backgroundColor: "#1E293B", borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 },
  text: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", textAlign: "center" },
});
