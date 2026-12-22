import React, { useState, useRef } from "react";
import {
  ActivityIndicator,
  Modal,
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
} from "react-native";
import { Image } from "expo-image";
import { ResizeMode, Video } from "expo-av";
import { Feather } from "@expo/vector-icons";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import {
  mediaList,
  moveLeft,
  serviceCopy,
  videoUrl,
} from "../../../../lib/servicePresentation";
export {
  serviceCopy,
  phase,
  phases,
  mediaList,
} from "../../../../lib/servicePresentation";
export function MediaOrder({
  items,
  change,
}: {
  items: string[];
  change: (urls: string[]) => void;
}) {
  const c = serviceCopy(useLanguage().lang);
  return items.length > 1 ? (
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {items.slice(1).map((url, i) => (
        <Pressable
          key={url}
          accessibilityLabel={c.left + " " + (i + 2)}
          onPress={() => change(moveLeft(items, i + 1))}
          style={{ padding: 14 }}
        >
          <Text style={{ color: "#067337" }}>← {i + 2}</Text>
        </Pressable>
      ))}
    </View>
  ) : null;
}
function Preview({ uri, close }: { uri: string; close: () => void }) {
  const c = serviceCopy(useLanguage().lang);
  const base = useRef(1);
  const [scale, setScale] = useState(1);
  const [offset, move] = useState({ x: 0, y: 0 });
  const start = useRef(offset);
  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onUpdate((e) => setScale(Math.min(5, Math.max(1, base.current * e.scale))))
    .onEnd((e) => {
      base.current = Math.min(5, Math.max(1, base.current * e.scale));
      if (base.current === 1) move({ x: 0, y: 0 });
    });
  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(scale > 1)
    .onBegin(() => {
      start.current = offset;
    })
    .onUpdate((e) =>
      move({
        x: start.current.x + e.translationX,
        y: start.current.y + e.translationY,
      }),
    );
  return (
    <Modal visible onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: "black" }}>
        <SafeAreaView style={{ flex: 1 }}>
          <GestureDetector gesture={Gesture.Simultaneous(pinch, pan)}>
            <View style={{ flex: 1, overflow: "hidden" }}>
              <Image
                source={{ uri }}
                contentFit="contain"
                style={{
                  flex: 1,
                  transform: [
                    { translateX: offset.x },
                    { translateY: offset.y },
                    { scale },
                  ],
                }}
              />
            </View>
          </GestureDetector>
          <Pressable
            style={{ alignSelf: "center", padding: 14 }}
            accessibilityLabel={c.exit}
            onPress={close}
          >
            <Feather name="x" color="white" size={25} />
          </Pressable>
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}
function Slide({
  uri,
  width,
  active,
  open,
}: {
  uri: string;
  width: number;
  active: boolean;
  open: () => void;
}) {
  const c = serviceCopy(useLanguage().lang);
  const [state, set] = useState("loading");
  return (
    <View
      style={{
        width,
        height: "100%",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {state === "loading" && <ActivityIndicator color="#057633" />}
      {state === "failed" ? (
        <Text>{c.failed}</Text>
      ) : videoUrl(uri) ? (
        active && (
          <Video
            source={{ uri }}
            useNativeControls
            resizeMode={ResizeMode.CONTAIN}
            style={StyleSheet.absoluteFill}
            onLoad={() => set("ready")}
            onError={() => set("failed")}
          />
        )
      ) : (
        <Pressable
          accessibilityLabel={c.preview}
          style={StyleSheet.absoluteFill}
          onPress={open}
        >
          <Image
            source={{ uri }}
            cachePolicy="memory-disk"
            transition={170}
            style={{ flex: 1 }}
            onLoad={() => set("ready")}
            onError={() => set("failed")}
          />
        </Pressable>
      )}
    </View>
  );
}
export function ServiceGallery({
  items,
}: {
  items: (string | null | undefined)[];
}) {
  const urls = mediaList(items),
    c = serviceCopy(useLanguage().lang);
  const [width, setWidth] = useState(0),
    [index, set] = useState(0),
    [preview, show] = useState(false);
  const pager = useRef<ScrollView>(null),
    strip = useRef<ScrollView>(null);
  const i = Math.min(index, urls.length - 1);
  if (!urls.length) return null;
  const size = Math.max(66, (width - 24) / 5);
  function go(j: number, scroll = true) {
    const next = (j + urls.length) % urls.length;
    set(next);
    if (scroll) pager.current?.scrollTo({ x: next * width, animated: true });
    strip.current?.scrollTo({
      x: Math.max(0, (next - 2) * (size + 6)),
      animated: true,
    });
  }
  return (
    <View style={{ gap: 7, marginVertical: 10 }}>
      <View
        style={{
          width: "100%",
          aspectRatio: width > 600 ? 3 : 1.8,
          borderRadius: 16,
          backgroundColor: "#e9f6ed",
          overflow: "hidden",
        }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        {width > 0 && (
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onContentSizeChange={() =>
              pager.current?.scrollTo({ x: i * width, animated: false })
            }
            onMomentumScrollEnd={(e) =>
              go(Math.round(e.nativeEvent.contentOffset.x / width), false)
            }
          >
            {urls.map((uri, j) =>
              Math.abs(i - j) < 2 ? (
                <Slide
                  key={uri}
                  uri={uri}
                  active={i === j}
                  width={width}
                  open={() => show(true)}
                />
              ) : (
                <View key={uri} style={{ width }} />
              ),
            )}
          </ScrollView>
        )}
        {urls.length > 1 && (
          <>
            {[-1, 1].map((dir) => (
              <Pressable
                key={dir}
                accessibilityLabel={dir < 0 ? c.previous : c.next}
                onPress={() => go(i + dir)}
                style={[styles.arrow, dir < 0 ? { left: 6 } : { right: 6 }]}
              >
                <Feather
                  name={dir < 0 ? "chevron-left" : "chevron-right"}
                  size={24}
                />
              </Pressable>
            ))}
            <Text style={styles.counter}>
              {i + 1}/{urls.length}
            </Text>
          </>
        )}
      </View>
      {urls.length > 1 && (
        <ScrollView
          horizontal
          ref={strip}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {urls.map((uri, j) => (
            <Pressable
              key={uri}
              accessibilityState={{ selected: i === j }}
              accessibilityLabel={c.preview + " " + (j + 1)}
              onPress={() => go(j)}
              style={[
                styles.thumb,
                {
                  width: size,
                  borderColor: i === j ? "#07913a" : "transparent",
                },
              ]}
            >
              {videoUrl(uri) ? (
                <Feather name="play" size={22} />
              ) : (
                <Image
                  cachePolicy="memory-disk"
                  style={StyleSheet.absoluteFill}
                  source={{ uri }}
                />
              )}
            </Pressable>
          ))}
        </ScrollView>
      )}
      {preview && <Preview uri={urls[i]} close={() => show(false)} />}
    </View>
  );
}
const styles = StyleSheet.create({
  arrow: {
    position: "absolute",
    top: "50%",
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "white",
    justifyContent: "center",
    alignItems: "center",
  },
  counter: {
    position: "absolute",
    top: 10,
    right: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    color: "white",
    backgroundColor: "#000b",
    borderRadius: 20,
  },
  thumb: {
    aspectRatio: 1.65,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 3,
    overflow: "hidden",
  },
});

import { getServicesFormSchema } from "@/lib/servicesFormSchemas";
export function ServiceFacts({
  slug,
  values,
}: {
  slug?: string | null;
  values?: Record<string, unknown>;
}) {
  const { t } = useLanguage();
  const label = (key: string, fallback: string) => {
    const id = key.replace(/\./g, "_");
    const translated = t(id);
    return !translated || translated === id ? fallback : translated;
  };
  const schema = getServicesFormSchema(slug || "", "publish");
  if (!schema || !values) return null;
  const fields = schema.fields.filter(
    (f) =>
      ![
        "title",
        "description",
        "currency",
        "priceMinor",
        "pricingModel",
        "packageBasicMinor",
        "packageStandardMinor",
        "packagePremiumMinor",
        "document",
        "image",
      ].includes(f.key) &&
      !["image", "document", "location", "address"].includes(f.type) &&
      values[f.key] != null,
  );
  if (!fields.length) return null;
  const facts = fields.map((f) => {
    const raw = values[f.key];
    const text = (Array.isArray(raw) ? raw : [raw])
      .map((value) => {
        if (typeof value === "boolean") return value ? "✓" : "–";
        const option = f.options?.find((o) => o.value === value);
        const fallback = String(value).replace(/_/g, " ");
        return option ? label(option.labelKey, fallback) : fallback;
      })
      .join(", ");
    const name = label(f.labelKey, f.key.replace(/([A-Z])/g, " $1"));
    return (
      <View
        key={f.key}
        style={{ minWidth: 100, flexGrow: 1, flexBasis: "45%" }}
      >
        <Text style={{ fontWeight: "700", color: "#075733" }}>{name}</Text>
        <Text>{text}</Text>
      </View>
    );
  });
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 12,
        padding: 14,
        backgroundColor: "#eaf7ef",
        borderRadius: 16,
      }}
    >
      {facts}
    </View>
  );
}
