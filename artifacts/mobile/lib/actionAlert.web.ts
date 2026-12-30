import type { AlertButton } from "react-native";

// React Native Web's Alert.alert does nothing. These screens use either a
// notice or one explicit action paired with cancel. Never infer consent.
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    if (typeof window === "undefined") return;
    const text = [title, message].filter(Boolean).join("\n\n");
    if (!buttons?.length) {
      window.alert(text);
      return;
    }
    const cancel = buttons.find(button => button.style === "cancel");
    const actions = buttons.filter(button => button.style !== "cancel");
    if (actions.length !== 1 || !cancel) {
      cancel?.onPress?.();
      return;
    }
    const action = actions[0];
    const confirmed = window.confirm([text, action.text].filter(Boolean).join("\n\n"));
    (confirmed ? action : cancel).onPress?.();
  },
};
