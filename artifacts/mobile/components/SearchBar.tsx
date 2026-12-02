import { Feather } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, TextInput, TouchableOpacity, View } from "react-native";

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** Opens camera / visual search (Gemini-backed on API). */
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
      {onCameraPress && (
        <TouchableOpacity onPress={onCameraPress} accessibilityLabel="Visual search" testID="search-camera-btn">
          <Feather name="camera" size={18} color="#0F766E" />
        </TouchableOpacity>
      )}
      {value.length > 0 && (
        <TouchableOpacity onPress={() => onChangeText("")}>
          <Feather name="x" size={16} color="#94a3b8" />
        </TouchableOpacity>
      )}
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
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  icon: {},
  input: { flex: 1, fontSize: 14, height: "100%", color: "#0F172A" },
});
