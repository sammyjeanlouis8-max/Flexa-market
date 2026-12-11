import React, { forwardRef, useEffect, useState, type RefObject } from "react";
import {
  findNodeHandle,
  Keyboard,
  Platform,
  ScrollView,
  type ScrollViewProps,
  type TextInput,
  UIManager,
  View,
} from "react-native";

type Props = ScrollViewProps & {
  /** Extra space kept above the keyboard (caret / sticky buttons). */
  bottomOffset?: number;
};

/**
 * ScrollView that grows bottom padding when the keyboard opens so focused
 * fields can scroll above it. Pair with `ensureFocusedInputVisible` onFocus.
 * Works with Android `adjustResize` and iOS keyboard insets.
 */
export const KeyboardAwareScrollViewCompat = forwardRef<ScrollView, Props>(
  function KeyboardAwareScrollViewCompat(
    { children, contentContainerStyle, bottomOffset = 28, ...props },
    ref,
  ) {
    const [pad, setPad] = useState(0);

    useEffect(() => {
      const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
      const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
      const show = Keyboard.addListener(showEvt, (e) => {
        const h = e.endCoordinates?.height ?? 0;
        // Android adjustResize already shrinks the window — keep modest pad so
        // the focused field still has room to scroll above the keyboard.
        setPad(Platform.OS === "android" ? Math.max(140, Math.round(h * 0.4)) : h + bottomOffset);
      });
      const hide = Keyboard.addListener(hideEvt, () => setPad(0));
      return () => {
        show.remove();
        hide.remove();
      };
    }, [bottomOffset]);

    return (
      <ScrollView
        ref={ref}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
        contentContainerStyle={[contentContainerStyle, pad > 0 ? { paddingBottom: pad } : null]}
        {...props}
      >
        {children}
      </ScrollView>
    );
  },
);

/**
 * Scroll a focused TextInput into view. Pass the ScrollView content wrapper
 * View as `contentRef` with `collapsable={false}`.
 */
export function ensureFocusedInputVisible(
  scrollRef: RefObject<ScrollView | null>,
  contentRef: RefObject<View | null>,
  fieldRef: RefObject<TextInput | View | null>,
) {
  const scroll = scrollRef.current;
  const content = contentRef.current;
  const field = fieldRef.current;
  if (!scroll || !content || !field) return;

  const contentHandle = findNodeHandle(content);
  const fieldHandle = findNodeHandle(field);
  if (!contentHandle || !fieldHandle) return;

  const run = () => {
    UIManager.measureLayout(
      fieldHandle,
      contentHandle,
      () => {},
      (_x, y) => {
        scroll.scrollTo({ y: Math.max(0, y - 20), animated: true });
      },
    );
  };
  setTimeout(run, Platform.OS === "ios" ? 60 : 140);
}
