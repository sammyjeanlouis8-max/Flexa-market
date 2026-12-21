import { Alert } from "react-native";

export function showVideoSheet(
  title: string,
  message: string,
  options: string[],
  record: () => void,
  pick: () => void,
) {
  Alert.alert(title, message, [
    { text: options[0], style: "cancel" },
    { text: options[1], onPress: record },
    { text: options[2], onPress: pick },
  ]);
}
