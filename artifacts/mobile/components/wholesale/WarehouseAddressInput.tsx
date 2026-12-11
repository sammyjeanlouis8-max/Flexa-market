import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  StyleSheet,
  useColorScheme,
} from "react-native";

export type WarehouseAddress = {
  country: string;
  address: string;
  postalCode: string;
  city: string;
  region: string;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
  addressSource: "manual" | "suggestion";
};

type Suggestion = {
  id: string;
  label: string;
  country: string;
};

type AddressDetails = Omit<WarehouseAddress, "addressSource" | "placeId">;

type Props = {
  value: WarehouseAddress;
  orange: string;
  disabled?: boolean;
  t: (key: string) => string;
  onChange: (value: WarehouseAddress) => void;
  searchAddresses: (
    query: string,
    country: string,
    signal: AbortSignal,
  ) => Promise<Suggestion[]>;
  resolveAddress: (id: string, country: string) => Promise<AddressDetails>;
};

const normalize = (value: string) => value.trim().toUpperCase();

function label(t: (key: string) => string, underscored: string, fallback: string) {
  const value = t(underscored);
  return value && value !== underscored ? value : fallback;
}

export function WarehouseAddressInput({
  value,
  orange,
  disabled = false,
  t,
  onChange,
  searchAddresses,
  resolveAddress,
}: Props) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  const dark = useColorScheme() === "dark";
  const labelColor = dark ? "#F3F4F6" : "#222222";
  const placeholderColor = dark ? "#4B5563" : "#4B5563";

  const revision = useRef(0);
  const latest = useRef(value);
  latest.current = value;

  const searchRef = useRef(searchAddresses);
  searchRef.current = searchAddresses;

  useEffect(() => {
    revision.current++;
    setExpanded(false);
    setResolving(false);
    setSuggestions([]);
    setFailed(false);
  }, [value.country]);

  useEffect(() => {
    return () => {
      revision.current++;
    };
  }, []);

  useEffect(() => {
    const query = value.address.trim();

    if (disabled || !expanded || !value.country || query.length < 3) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;

    setLoading(true);
    setFailed(false);
    setSuggestions([]);

    const timer = setTimeout(async () => {
      try {
        const results = await searchRef.current(query, value.country, controller.signal);
        if (!active) return;
        setSuggestions(
          results
            .filter((item) => normalize(item.country) === normalize(value.country))
            .slice(0, 5),
        );
      } catch {
        if (active && !controller.signal.aborted) {
          setSuggestions([]);
          setFailed(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [value.address, value.country, expanded, disabled]);

  function updateAddress(address: string) {
    revision.current++;
    setResolving(false);
    setExpanded(true);
    onChange({
      ...value,
      address,
      city: "",
      region: "",
      latitude: null,
      longitude: null,
      placeId: null,
      addressSource: "manual",
    });
  }

  function updatePostalCode(postalCode: string) {
    revision.current++;
    setResolving(false);
    onChange({
      ...value,
      postalCode,
      latitude: null,
      longitude: null,
      placeId: null,
      addressSource: "manual",
    });
  }

  async function selectAddress(item: Suggestion) {
    if (disabled) return;
    const requestId = ++revision.current;
    const country = value.country;

    setExpanded(false);
    setSuggestions([]);
    setResolving(true);
    setFailed(false);

    try {
      const details = await resolveAddress(item.id, country);
      if (requestId !== revision.current || latest.current.country !== country) return;
      if (normalize(details.country) !== normalize(country)) {
        throw new Error("COUNTRY_MISMATCH");
      }
      onChange({
        ...latest.current,
        ...details,
        country,
        address: details.address || item.label,
        postalCode: details.postalCode || latest.current.postalCode,
        placeId: item.id,
        addressSource: "suggestion",
      });
    } catch {
      if (requestId === revision.current) setFailed(true);
    } finally {
      if (requestId === revision.current) setResolving(false);
    }
  }

  function keepManualAddress() {
    revision.current++;
    setExpanded(false);
    setResolving(false);
    setSuggestions([]);
    setFailed(false);
    onChange({
      ...value,
      placeId: null,
      latitude: null,
      longitude: null,
      addressSource: "manual",
    });
  }

  return (
    <View style={styles.container} testID="wholesale-warehouse-address-input">
      <Text style={[styles.label, { color: labelColor }]}>
        {label(t, "wholesale_fullAddress", "Full address")} *
      </Text>

      <View style={styles.inputWrapper}>
        <TextInput
          value={value.address}
          editable={!disabled && !!value.country}
          placeholder={label(t, "wholesale_addressPlaceholder", "Enter warehouse address")}
          placeholderTextColor={placeholderColor}
          onChangeText={updateAddress}
          autoCorrect={false}
          maxLength={300}
          style={styles.input}
          testID="wholesale-warehouse-address"
        />
        {(loading || resolving) && <ActivityIndicator size="small" color={orange} />}
      </View>

      {expanded && suggestions.length > 0 && (
        <View style={styles.suggestions} testID="wholesale-warehouse-address-suggestions">
          {suggestions.map((item) => (
            <Pressable
              key={item.id}
              disabled={disabled}
              accessibilityRole="button"
              onPress={() => selectAddress(item)}
              style={styles.suggestionRow}
            >
              <Text style={{ color: orange }}>⌖</Text>
              <Text style={styles.suggestionText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {!!value.address.trim() && (expanded || failed || resolving) && (
        <Pressable disabled={disabled} onPress={keepManualAddress} style={styles.manualButton}>
          <Text style={{ color: orange, fontSize: 12, fontWeight: "600" }}>
            {label(t, "wholesale_useEnteredAddress", "Use this address")}
          </Text>
        </Pressable>
      )}

      {failed && (
        <Text style={styles.helper}>
          {label(t, "wholesale_manualAddressAvailable", "You can enter your address manually.")}
        </Text>
      )}

      <Text style={[styles.label, { color: labelColor }]}>{label(t, "wholesale_postalCode", "Postal code")}</Text>

      <TextInput
        value={value.postalCode}
        editable={!disabled}
        onChangeText={updatePostalCode}
        placeholder={label(t, "wholesale_postalCodePlaceholder", "Enter postal code")}
        placeholderTextColor={placeholderColor}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={20}
        style={styles.postalInput}
        testID="wholesale-warehouse-postal"
      />

      {value.addressSource === "suggestion" && (
        <Text style={styles.helper}>
          {[value.city, value.region].filter(Boolean).join(", ")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 12 },
  label: {
    fontSize: 12,
    fontWeight: "600",
    color: "#222222",
    marginBottom: 6,
    marginTop: 10,
  },
  inputWrapper: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#DDDDDD",
    borderRadius: 9,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  input: {
    flex: 1,
    minHeight: 44,
    fontSize: 14,
    color: "#222222",
  },
  postalInput: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#DDDDDD",
    borderRadius: 9,
    paddingHorizontal: 12,
    fontSize: 14,
    backgroundColor: "#FFFFFF",
    color: "#222222",
  },
  suggestions: {
    marginTop: 5,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 9,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  suggestionRow: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#EEEEEE",
  },
  suggestionText: {
    flex: 1,
    fontSize: 13,
    color: "#333333",
  },
  manualButton: {
    minHeight: 44,
    justifyContent: "center",
  },
  helper: {
    fontSize: 11,
    color: "#777777",
    marginTop: 6,
  },
});
