import { ActionSheetIOS } from "react-native";

export function showVideoSheet(
  title: string,
  message: string,
  options: string[],
  record: () => void,
  pick: () => void,
) {
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title,
      message,
      options,
      cancelButtonIndex: 0,
      userInterfaceStyle: "light",
    },
    (index) => {
      if (index === 1) record();
      if (index === 2) pick();
    },
  );
}
