import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, View, type KeyboardEvent } from "react-native";
import { chatKeyboardInset, remainingImeHeight } from "@/lib/chatKeyboardInset";

type Props = {
  top: number;
  bottom: number;
  backgroundColor: string;
  children: React.ReactNode;
};

/** Measure a fixed outer frame so changing the inner padding cannot feed back into its height. */
export function ChatKeyboardFrame({ top, bottom, backgroundColor, children }: Props) {
  const frame = useRef<View>(null);
  const restingFrame = useRef({ width: 0, height: 0 });
  const generation = useRef(0);
  const [androidKeyboardPad, setPad] = useState(0);
  const [open, setOpen] = useState(false);
  const measure = useCallback((metrics: ReturnType<typeof Keyboard.metrics>) => {
    const request = ++generation.current;
    setOpen(!!metrics && metrics.height > 0);
    if (!metrics || metrics.height <= 0) setPad(0);
    frame.current?.measureInWindow((_x, y, width, height) => {
      if (request !== generation.current || !width || !height) return;
      const resting = restingFrame.current;
      if (resting.width !== width) restingFrame.current = { width, height: 0 };
      if (!metrics || metrics.height <= 0) {
        // adjustResize can shrink the frame before keyboardDidShow fires.
        restingFrame.current.height = Math.max(restingFrame.current.height, height);
        return;
      }
      const overlap = chatKeyboardInset(y + height, metrics);
      const unhandled = remainingImeHeight(restingFrame.current.height, height, metrics.height);
      setPad(Math.max(overlap, unhandled));
    });
  }, []);
  const refresh = useCallback(() => {
    if (Platform.OS === "android") measure(Keyboard.metrics());
  }, [measure]);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    let settled: ReturnType<typeof setTimeout> | undefined;
    const show = Keyboard.addListener("keyboardDidShow", (event: KeyboardEvent) => {
      measure(event.endCoordinates);
      // Recheck after the native window and suggestion strip finish resizing.
      clearTimeout(settled);
      settled = setTimeout(refresh, 250);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => measure(undefined));
    refresh();
    return () => {
      ++generation.current;
      clearTimeout(settled);
      show.remove();
      hide.remove();
    };
  }, [measure, refresh]);

  const style = { flex: 1, backgroundColor, paddingTop: top };
  if (Platform.OS !== "android") {
    return (
      <KeyboardAvoidingView style={style} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {children}
      </KeyboardAvoidingView>
    );
  }
  return (
    <View ref={frame} collapsable={false} style={style} onLayout={refresh}>
      <View style={{ flex: 1, paddingBottom: androidKeyboardPad + (open ? 0 : Math.max(0, bottom - 8)) }}>
        {children}
      </View>
    </View>
  );
}
