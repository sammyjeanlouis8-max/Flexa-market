import { Feather } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, TextInput, TouchableOpacity, View } from "react-native";
import { useScreenText } from "@/hooks/useScreenText";

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** Opens Smart Scan / camera entry when provided. */
  onCameraPress?: () => void;
}

export function SearchBar({
  value,
  onChangeText,
  onSubmit,
  placeholder = "Search Flexa Market…",
  autoFocus,
  onCameraPress,
}: SearchBarProps) {
  const tr = useScreenText();
  return (
    <View style={styles.container}>
      <Feather name="search" size={18} color="#94a3b8" style={styles.icon} />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor="#94a3b8"
        returnKeyType="search"
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
      />
      {value.length > 0 && (
        <TouchableOpacity onPress={() => onChangeText("")} accessibilityLabel={tr("Clear search")}>
          <Feather name="x" size={16} color="#94a3b8" />
        </TouchableOpacity>
      )}
      {onCameraPress ? (
        <TouchableOpacity
          onPress={onCameraPress}
          accessibilityLabel={tr("Open Smart Scan camera")}
          testID="search-smart-scan-camera"
        >
          <Feather name="camera" size={18} color="#64748B" />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 10,
    height: 36,
    gap: 6,
  },
  icon: {},
  input: { flex: 1, fontSize: 14, height: "100%", color: "#0F172A" },
});
