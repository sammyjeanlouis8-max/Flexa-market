import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, View, type KeyboardEvent } from "react-native";
import { chatKeyboardInset } from "@/lib/chatKeyboardInset";

type Props = {
  top: number;
  bottom: number;
  backgroundColor: string;
  children: React.ReactNode;
};

/** Measure a fixed outer frame so changing the inner padding cannot feed back into its height. */
export function ChatKeyboardFrame({ top, bottom, backgroundColor, children }: Props) {
  const frame = useRef<View>(null);
  const generation = useRef(0);
  const [androidKeyboardPad, setPad] = useState(0);
  const [open, setOpen] = useState(false);
  const measure = useCallback((metrics: ReturnType<typeof Keyboard.metrics>) => {
    const request = ++generation.current;
    setOpen(!!metrics && metrics.height > 0);
    if (!metrics || metrics.height <= 0) {
      setPad(0);
      return;
    }
    frame.current?.measureInWindow((_x, y, _width, height) => {
      if (request === generation.current) setPad(chatKeyboardInset(y + height, metrics));
    });
  }, []);
  const refresh = useCallback(() => {
    if (Platform.OS === "android") measure(Keyboard.metrics());
  }, [measure]);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", (event: KeyboardEvent) => measure(event.endCoordinates));
    const hide = Keyboard.addListener("keyboardDidHide", () => measure(undefined));
    refresh();
    return () => {
      ++generation.current;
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
