import React, { useCallback, useRef, useState } from "react";
import {
  Image,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { clampGalleryIndex } from "@/lib/galleryNav";
import { useScreenText } from "@/hooks/useScreenText";

export function ServicePhotoPager({
  photos,
  testID = "service-photo-pager",
}: {
  photos: string[];
  testID?: string;
}) {
  const tr = useScreenText();
  const { width: winW } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [pagerWidth, setPagerWidth] = useState(0);
  const pagerRef = useRef<ScrollView>(null);
  const widthRef = useRef(0);
  const indexRef = useRef(0);

  const showPhoto = useCallback(
    (nextIndex: number, fromPager = false) => {
      const next = clampGalleryIndex(nextIndex, photos.length);
      indexRef.current = next;
      setIndex(next);
      const width = widthRef.current || winW;
      if (!fromPager && width > 0) {
        pagerRef.current?.scrollTo({ x: next * width, y: 0, animated: true });
      }
    },
    [photos.length, winW],
  );

  if (photos.length === 0) return null;

  return (
    <View style={styles.block} testID={testID}>
      <View
        onLayout={(event) => {
          const width = Math.round(event.nativeEvent.layout.width);
          if (width > 0 && width !== widthRef.current) {
            widthRef.current = width;
            setPagerWidth(width);
            requestAnimationFrame(() => {
              pagerRef.current?.scrollTo({
                x: indexRef.current * width,
                y: 0,
                animated: false,
              });
            });
          }
        }}
      >
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          nestedScrollEnabled
          directionalLockEnabled
          disableIntervalMomentum
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          onMomentumScrollEnd={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
            const width = Math.max(1, widthRef.current || winW);
            showPhoto(Math.round(event.nativeEvent.contentOffset.x / width), true);
          }}
        >
          {photos.map((uri, idx) => (
            <Image
              key={`${uri}-${idx}`}
              source={{ uri }}
              resizeMode="cover"
              style={[styles.hero, { width: pagerWidth || winW }]}
            />
          ))}
        </ScrollView>
      </View>
      {photos.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
          {photos.map((uri, idx) => (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Open photo")}
              key={`${uri}-${idx}`}
              onPress={() => showPhoto(idx)}
              style={[styles.thumb, idx === index && styles.thumbOn]}
            >
              <Image source={{ uri }} style={styles.thumbImg} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 12 },
  hero: { aspectRatio: 16 / 10, backgroundColor: "#E7F6EF" },
  thumbs: { gap: 8, paddingTop: 10 },
  thumb: {
    width: 64,
    height: 48,
    borderRadius: 8,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
  },
  thumbOn: { borderColor: "#008F5B" },
  thumbImg: { width: "100%", height: "100%" },
});
