import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { autopartsCategoryImageSource } from "@/lib/autopartsCategoryImages";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export function AutopartsCategoryImage({ slug }: { slug: string }) {
  const [failed, setFailed] = useState<string>();
  const source = autopartsCategoryImageSource(slug);
  return (
    <View style={styles.frame}>
      {source && failed !== slug ? (
        <Image source={source} contentFit="cover" style={StyleSheet.absoluteFill}
          recyclingKey={slug} onError={() => setFailed(slug)} />
      ) : (
        <Feather name="tool" size={24} color={T.accent} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: "100%",
    aspectRatio: 1,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
  },
});
