import React, { useRef, useState } from "react";
import { Animated, View } from "react-native";
import { Image } from "expo-image";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

const bound = (value: number, max: number) => Math.max(-max, Math.min(max, value));

/** Own pan gestures only while enlarged. At 1x the horizontal pager owns swipes. */
export function ZoomPhoto({ uri, width, label, onZoom }: {
  uri: string; width: number; label: string; onZoom: (active: boolean) => void;
}) {
  const [enlarged, setEnlarged] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  const offset = useRef(new Animated.ValueXY()).current;
  const size = useRef(1);
  const pinching = useRef(false);
  const base = useRef(1);
  const height = useRef(0);
  const position = useRef({ x: 0, y: 0 });
  const panStart = useRef(position.current);
  function translate(x: number, y: number) {
    const range = (size.current - 1) / 2;
    position.current = { x: bound(x, width * range), y: bound(y, height.current * range) };
    offset.setValue(position.current);
  }
  function resize(value: number) {
    size.current = Math.max(1, Math.min(4, value));
    scale.setValue(size.current);
    translate(position.current.x, position.current.y);
  }
  function settle() {
    if (size.current < 1.05) resize(1);
    setEnlarged(size.current > 1);
    onZoom(size.current > 1);
  }
  const pinch = Gesture.Pinch().runOnJS(true)
    .onStart(() => { pinching.current = true; base.current = size.current; onZoom(true); })
    .onUpdate(e => resize(base.current * e.scale))
    .onFinalize(() => {
      if (!pinching.current) return;
      pinching.current = false;
      settle();
    });
  const pan = Gesture.Pan().enabled(enlarged).maxPointers(1).runOnJS(true)
    .onStart(() => { panStart.current = position.current; })
    .onUpdate(e => translate(panStart.current.x + e.translationX, panStart.current.y + e.translationY));
  const doubleTap = Gesture.Tap().numberOfTaps(2).runOnJS(true)
    .onEnd((_e, success) => { if (success) { resize(enlarged ? 1 : 2); settle(); } });
  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
      <View style={{ width, height: "100%", overflow: "hidden" }} onLayout={e => { height.current = e.nativeEvent.layout.height; }}>
        <Animated.View style={{ flex: 1, transform: [...offset.getTranslateTransform(), { scale }] }}>
          <Image source={{ uri }} accessibilityLabel={label} contentFit="contain" style={{ flex: 1 }} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
