import React, { useCallback, useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, View, type KeyboardEvent } from "react-native";
import { androidChatKeyboardPad } from "@/lib/chatKeyboardInset";

type Props = {
  top: number;
  bottom: number;
  backgroundColor: string;
  children: React.ReactNode;
};

type KeyboardMetrics = { screenY: number; height: number };

/** Measure a fixed outer frame so changing the inner padding cannot feed back into its height. */
export function ChatKeyboardFrame({ top, bottom, backgroundColor, children }: Props) {
  const frame = useRef<View>(null);
  const restingFrame = useRef({ width: 0, height: 0 });
  const keyboardRef = useRef<KeyboardMetrics | null>(null);
  const generation = useRef(0);
  const [androidKeyboardPad, setPad] = useState(0);
  const [open, setOpen] = useState(false);

  const applyPad = useCallback((metrics: KeyboardMetrics | null, frameBottom: number, currentHeight: number) => {
    if (!metrics || metrics.height <= 0) {
      setPad(0);
      return;
    }
    setPad(androidChatKeyboardPad({
      keyboardHeight: metrics.height,
      restingHeight: restingFrame.current.height,
      currentHeight,
      frameBottom,
      keyboardScreenY: metrics.screenY,
      bottomInset: bottom,
      screenHeight: Dimensions.get("screen").height,
    }));
  }, [bottom]);

  const measure = useCallback((metrics: KeyboardMetrics | null | undefined) => {
    const request = ++generation.current;
    const visible = !!metrics && metrics.height > 0;
    keyboardRef.current = visible ? { screenY: metrics.screenY, height: metrics.height } : null;
    setOpen(visible);
    // Lift immediately from the keyboard height. Waiting for measureInWindow
    // left the composer under the keyboard when the callback was dropped.
    if (visible && metrics) {
      setPad(androidChatKeyboardPad({
        keyboardHeight: metrics.height,
        restingHeight: restingFrame.current.height,
        currentHeight: restingFrame.current.height,
        frameBottom: Dimensions.get("screen").height,
        keyboardScreenY: 0,
        bottomInset: bottom,
        screenHeight: Dimensions.get("screen").height,
      }));
    } else {
      setPad(0);
    }
    frame.current?.measureInWindow((_x, y, width, height) => {
      if (request !== generation.current || !width || !height) return;
      const resting = restingFrame.current;
      // Ignore 1px width noise from the keyboard animation. A real rotation
      // changes width enough that the old resting height must be discarded.
      if (Math.abs(resting.width - width) > 2) restingFrame.current = { width, height: 0 };
      else if (resting.width === 0) restingFrame.current.width = width;
      const keyboard = keyboardRef.current;
      if (!keyboard) {
        restingFrame.current.height = Math.max(restingFrame.current.height, height);
        setPad(0);
        return;
      }
      applyPad(keyboard, y + height, height);
    });
  }, [applyPad]);

  const refresh = useCallback(() => {
    if (Platform.OS !== "android") return;
    const metrics = Keyboard.metrics();
    if (metrics && metrics.height > 0) {
      measure(metrics);
      return;
    }
    // keyboardDidShow can arrive before Keyboard.metrics() is populated.
    // Keep the last shown keyboard instead of treating that gap as closed.
    if (keyboardRef.current && Keyboard.isVisible()) {
      measure(keyboardRef.current);
      return;
    }
    measure(null);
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
    const hide = Keyboard.addListener("keyboardDidHide", () => measure(null));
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
