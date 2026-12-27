import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  Modal,
  FlatList,
  StyleSheet,
  SafeAreaView,
  Platform,
  useWindowDimensions,
  useColorScheme,
} from "react-native";
import {
  countryFlag,
  filterWarehouseCountries,
  type WarehouseCountryOption,
} from "@/lib/warehouseCountries";

export type Country = WarehouseCountryOption;

type CountryPickerProps = {
  countries: Country[];
  value: string;
  onChange: (value: string) => void;
  orange: string;
  t: (key: string) => string;
  compact?: boolean;
  disabled?: boolean;
};

function label(t: (key: string) => string, underscored: string, dotted: string, fallback: string) {
  const a = t(underscored);
  if (a && a !== underscored) return a;
  const b = t(dotted);
  if (b && b !== dotted) return b;
  return fallback;
}

export function CountryPicker({
  countries,
  value,
  onChange,
  orange,
  t,
  compact = false,
  disabled = false,
}: CountryPickerProps) {
  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState("");
  const { width } = useWindowDimensions();
  const dark = useColorScheme() === "dark";
  const sheetMax = width >= 768 ? 540 : undefined;

  const selected = countries.find((country) => country.value === value);

  const filtered = useMemo(
    () => filterWarehouseCountries(countries, search),
    [countries, search],
  );

  function close() {
    setVisible(false);
    setSearch("");
  }

  function select(country: Country) {
    onChange(country.value);
    close();
  }

  const selectLabel = label(t, "wholesale_selectCountry", "wholesale.selectCountry", "Select a country");
  const searchLabel = label(t, "wholesale_searchCountry", "wholesale.searchCountry", "Search countries...");
  const emptyLabel = label(t, "wholesale_noCountryFound", "wholesale.noCountryFound", "No country found");
  const countryLabel = label(t, "wholesale_country", "wholesale.country", "Country");
  const closeLabel = label(t, "common_close", "common.close", "Close");
  const clearLabel = label(t, "common_clear", "common.clear", "Clear");

  return (
    <View style={compact ? styles.compactContainer : styles.container} testID="wholesale-warehouse-country-picker">
      {!compact && <Text style={[styles.label, dark ? { color: "#F3F4F6" } : null]}>
        {countryLabel}
        <Text style={{ color: "#DC2626" }}> *</Text>
      </Text>}

      <Pressable
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={compact && selected ? selectLabel + ", " + selected.name : selectLabel}
        accessibilityState={{
          expanded: visible,
          disabled,
        }}
        onPress={() => setVisible(true)}
        style={[styles.selector, compact && styles.compactSelector, disabled && { opacity: 0.5 }]}
        testID="wholesale-warehouse-country-selector"
      >
        <Text style={compact ? styles.compactFlag : styles.flag}>{selected ? countryFlag(selected.code) : "🌐"}</Text>

        <Text
          numberOfLines={1}
          style={[styles.selectedText, compact && { fontSize: 12 }, !selected && { color: "#888888" }]}
        >
          {selected?.name ?? selectLabel}
        </Text>

        <Text style={styles.chevron}>⌄</Text>
      </Pressable>

      <Modal
        visible={visible}
        transparent
        animationType="slide"
        onRequestClose={close}
      >
        <View style={styles.overlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={close}
            accessibilityLabel={closeLabel}
          />

          <SafeAreaView style={[styles.sheet, sheetMax ? { maxWidth: sheetMax } : null]}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <Text style={styles.title}>{selectLabel}</Text>

              <Pressable
                onPress={close}
                style={styles.closeButton}
                accessibilityLabel={closeLabel}
              >
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>

            <View style={styles.searchBox}>
              <Text style={styles.searchIcon}>⌕</Text>

              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={searchLabel}
                placeholderTextColor="#4B5563"
                autoCorrect={false}
                autoCapitalize="none"
                style={styles.searchInput}
                testID="wholesale-warehouse-country-search"
              />

              {search.length > 0 && (
                <Pressable
                  onPress={() => setSearch("")}
                  accessibilityLabel={clearLabel}
                  hitSlop={10}
                >
                  <Text style={styles.closeText}>×</Text>
                </Pressable>
              )}
            </View>

            <FlatList
              data={filtered}
              keyExtractor={(item) => item.code || item.value}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              initialNumToRender={20}
              ListEmptyComponent={<Text style={styles.empty}>{emptyLabel}</Text>}
              renderItem={({ item }) => {
                const active = item.value === value;

                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{
                      checked: active,
                    }}
                    onPress={() => select(item)}
                    style={[
                      styles.countryRow,
                      active && {
                        backgroundColor: "#FFF3E8",
                      },
                    ]}
                    testID={`wholesale-warehouse-country-${item.code || item.value}`}
                  >
                    <Text style={styles.flag}>{countryFlag(item.code)}</Text>

                    <Text
                      style={[
                        styles.countryName,
                        active && {
                          color: orange,
                          fontWeight: "600",
                        },
                      ]}
                    >
                      {item.name}
                    </Text>

                    {active && (
                      <Text
                        style={[
                          styles.check,
                          { color: orange },
                        ]}
                      >
                        ✓
                      </Text>
                    )}
                  </Pressable>
                );
              }}
            />
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  compactContainer: { width: 99 },
  compactSelector: { minHeight: 32, paddingHorizontal: 6, gap: 4, borderRadius: 8 },
  compactFlag: { fontSize: 18 },
  container: {
    marginBottom: 14,
  },

  label: {
    fontSize: 13,
    fontWeight: "600",
    color: "#222222",
    marginBottom: 6,
  },

  selector: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#DDDDDD",
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 10,
  },

  flag: {
    fontSize: 23,
  },

  selectedText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500",
    color: "#222222",
  },

  chevron: {
    fontSize: 22,
    color: "#777777",
  },

  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "flex-end",
    alignItems: "center",
  },

  sheet: {
    width: "100%",
    maxWidth: 540,
    height: "72%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: "hidden",
    ...(Platform.OS === "web" ? { maxHeight: 640 } : null),
  },

  handle: {
    width: 36,
    height: 4,
    borderRadius: 4,
    backgroundColor: "#DDDDDD",
    alignSelf: "center",
    marginTop: 9,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },

  title: {
    fontSize: 17,
    fontWeight: "700",
    color: "#222222",
  },

  closeButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },

  closeText: {
    fontSize: 24,
    color: "#666666",
  },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F5F5",
    borderRadius: 10,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 12,
    minHeight: 44,
    gap: 8,
  },

  searchIcon: {
    fontSize: 22,
    color: "#777777",
  },

  searchInput: {
    flex: 1,
    fontSize: 14,
    color: "#222222",
    minHeight: 44,
  },

  countryRow: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#EEEEEE",
  },

  countryName: {
    flex: 1,
    fontSize: 14,
    color: "#222222",
  },

  check: {
    fontSize: 18,
    fontWeight: "700",
  },

  empty: {
    textAlign: "center",
    padding: 24,
    color: "#888888",
  },
});
