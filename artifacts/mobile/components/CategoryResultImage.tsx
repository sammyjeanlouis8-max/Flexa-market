import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { resolveMediaUrl } from "@/lib/mediaUrl";

/** Keep recycled rows sized while media loads, fails, or has no URL. */
export function CategoryResultImage({
  uri,
  style,
}: {
  uri?: string | null;
  style: StyleProp<ViewStyle>;
}) {
  const url = resolveMediaUrl(uri);
  const [failed, setFailed] = useState<string>();
  return (
    <View style={[styles.frame, style]}>
      <Feather name="image" size={20} color="#64748B" />
      {url && failed !== url ? (
        <Image
          source={{ uri: url }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={url}
          onError={() => setFailed(url)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#F1F5F9",
  },
});
