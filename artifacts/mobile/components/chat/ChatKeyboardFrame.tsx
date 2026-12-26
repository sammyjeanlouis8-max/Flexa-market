import React, { useCallback, useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, View, type KeyboardEvent } from "react-native";
import { androidKeyboardLift, resolveAndroidKeyboardHeight } from "@/lib/chatKeyboardInset";

type Props = {
  top: number;
  bottom: number;
  backgroundColor: string;
  children: React.ReactNode;
};

type KeyboardMetrics = { screenY: number; height: number };

/** Keep the Android composer above the keyboard. Layout refreshes may recompute
 * the lift, but only keyboardDidHide is allowed to clear it. */
export function ChatKeyboardFrame({ top, bottom, backgroundColor, children }: Props) {
  const openRef = useRef(false);
  const heightRef = useRef(0);
  const restingWindow = useRef(0);
  const [androidKeyboardPad, setPad] = useState(0);
  const [open, setOpen] = useState(false);

  const windowHeight = () => Dimensions.get("window").height;
  const screenHeight = () => Dimensions.get("screen").height;

  const publishLift = useCallback(() => {
    if (!openRef.current) {
      setPad(0);
      setOpen(false);
      return;
    }
    const current = windowHeight();
    if (!(restingWindow.current > 0)) restingWindow.current = current;
    setOpen(true);
    setPad(androidKeyboardLift({
      keyboardOpen: true,
      keyboardHeight: heightRef.current,
      restingWindowHeight: restingWindow.current,
      currentWindowHeight: current,
      bottomInset: bottom,
    }));
  }, [bottom]);

  const rememberClosedWindow = useCallback(() => {
    if (openRef.current) return;
    const current = windowHeight();
    if (current > 0) restingWindow.current = Math.max(restingWindow.current, current);
  }, []);

  const openKeyboard = useCallback((metrics: KeyboardMetrics | null | undefined) => {
    const height = resolveAndroidKeyboardHeight(metrics, screenHeight());
    if (height <= 0) return false;
    if (!openRef.current) rememberClosedWindow();
    openRef.current = true;
    heightRef.current = height;
    publishLift();
    return true;
  }, [publishLift, rememberClosedWindow]);

  const refresh = useCallback(() => {
    if (Platform.OS !== "android") return;
    rememberClosedWindow();
    if (openRef.current) {
      const metrics = Keyboard.metrics();
      const height = resolveAndroidKeyboardHeight(metrics, screenHeight());
      if (height > 0) heightRef.current = height;
      publishLift();
      return;
    }
    if (Keyboard.isVisible()) openKeyboard(Keyboard.metrics());
  }, [openKeyboard, publishLift, rememberClosedWindow]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    rememberClosedWindow();
    const show = Keyboard.addListener("keyboardDidShow", (event: KeyboardEvent) => {
      openKeyboard(event.endCoordinates);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      openRef.current = false;
      heightRef.current = 0;
      setOpen(false);
      setPad(0);
      restingWindow.current = windowHeight();
    });
    const dimensions = Dimensions.addEventListener("change", () => {
      if (openRef.current) publishLift();
      else rememberClosedWindow();
    });
    // Recover if the show event was missed or a layout pass raced the first lift.
    const poll = setInterval(refresh, 300);
    refresh();
    return () => {
      show.remove();
      hide.remove();
      dimensions.remove();
      clearInterval(poll);
    };
  }, [openKeyboard, publishLift, refresh, rememberClosedWindow]);

  const style = { flex: 1, backgroundColor, paddingTop: top };
  if (Platform.OS !== "android") {
    return (
      <KeyboardAvoidingView style={style} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {children}
      </KeyboardAvoidingView>
    );
  }
  return (
    <View style={style} onLayout={refresh}>
      <View style={{ flex: 1, paddingBottom: androidKeyboardPad + (open ? 0 : Math.max(0, bottom - 8)) }}>
        {children}
      </View>
    </View>
  );
}
