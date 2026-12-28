import React, { useCallback, useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, View, type KeyboardEvent } from "react-native";
import { androidKeyboardLift, resolveAndroidKeyboardHeight } from "@/lib/chatKeyboardInset";

type Props = {
  top: number;
  bottom: number;
  backgroundColor: string;
  children: React.ReactNode;
  reserveBottomOnIOS?: boolean;
};

type KeyboardMetrics = { screenY: number; height: number };

/** Keep the Android composer above the keyboard. Layout refreshes may recompute
 * the lift, but only keyboardDidHide is allowed to clear it. */
export function ChatKeyboardFrame({ top, bottom, backgroundColor, children, reserveBottomOnIOS = false }: Props) {
  const frameRef = useRef<View>(null);
  const keyboardY = useRef(0);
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
    const lift = androidKeyboardLift({
      keyboardOpen: true,
      keyboardHeight: heightRef.current,
      restingWindowHeight: restingWindow.current,
      currentWindowHeight: current,
      bottomInset: bottom,
    });
    if (!frameRef.current) setPad(lift);
    // Dimensions alone can claim a full resize while a screen still overlaps
    // the keyboard. Supplement it with the outer frame, never the padded child.
    frameRef.current?.measureInWindow((_x, y, _width, height) => {
      if (!openRef.current) return;
      if (height <= 0) { setPad(lift); return; }
      setPad(androidKeyboardLift({
        keyboardOpen: true, keyboardHeight: heightRef.current,
        restingWindowHeight: restingWindow.current, currentWindowHeight: windowHeight(),
        bottomInset: bottom, frameBottom: y + height, keyboardScreenY: keyboardY.current,
      }));
    });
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
    keyboardY.current = Number(metrics?.screenY) || 0;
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
      if (metrics && Number.isFinite(metrics.screenY)) keyboardY.current = metrics.screenY;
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
      keyboardY.current = 0;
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
        <View style={{ flex: 1, paddingBottom: reserveBottomOnIOS ? bottom : 0 }}>{children}</View>
      </KeyboardAvoidingView>
    );
  }
  return (
    <View ref={frameRef} collapsable={false} style={style} onLayout={refresh}>
      <View style={{ flex: 1, paddingBottom: androidKeyboardPad + (open ? 0 : Math.max(0, bottom)) }}>
        {children}
      </View>
    </View>
  );
}
