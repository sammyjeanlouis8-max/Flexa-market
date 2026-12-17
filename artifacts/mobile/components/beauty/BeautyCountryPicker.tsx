import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import {
  MARKETPLACE_ALL_COUNTRIES,
  isMarketplaceAllCountries,
  useMarketplace,
} from "@/context/MarketplaceContext";
import { canAdminSelectAllCountries } from "@/lib/adminCountryAccess";
import { hasMinRole } from "@/lib/adminAccess";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { beautyTheme as T } from "@/lib/beautyTheme";

const BEAUTY_COUNTRIES = ["Haiti", "Dominican Republic", "United States"] as const;

/**
 * Native Beauty location switcher.
 * Shoppers stay on profile/marketplace country; Moderator+ can browse HT/DO.
 * Super Admin / global-country admin also get All Countries (matches Home web).
 */
export function BeautyCountryPicker({
  value,
  onChange,
}: {
  value?: string;
  onChange: (country: string) => void;
}) {
  const { user } = useAuth();
  const { setCountry } = useMarketplace();
  const canSwitch = hasMinRole(user, "moderator");
  const canAll = canAdminSelectAllCountries(user);
  const active = (value || "").trim();
  const allOn = isMarketplaceAllCountries(active);

  if (!canSwitch) {
    if (!active || allOn) return null;
    return (
      <View style={styles.locked}>
        <Feather name="map-pin" size={14} color={T.rose} />
        <Text style={styles.lockedText} numberOfLines={1}>
          {COUNTRY_FLAGS[active] ? `${COUNTRY_FLAGS[active]} ` : ""}
          {active}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.row}>
      {canAll ? (
        <Pressable
          testID="beauty-country-all"
          style={[styles.chip, allOn && styles.chipOn]}
          onPress={() => {
            onChange(MARKETPLACE_ALL_COUNTRIES);
            void setCountry(MARKETPLACE_ALL_COUNTRIES);
          }}
        >
          <Text style={[styles.chipText, allOn && styles.chipTextOn]}>🌍 All</Text>
        </Pressable>
      ) : null}
      {BEAUTY_COUNTRIES.map((c) => {
        const on = !allOn && active.toLowerCase() === c.toLowerCase();
        return (
          <Pressable
            key={c}
            testID={`beauty-country-${c.replace(/\s+/g, "-").toLowerCase()}`}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => {
              onChange(c);
              void setCountry(c);
            }}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>
              {COUNTRY_FLAGS[c] ? `${COUNTRY_FLAGS[c]} ` : ""}
              {c === "Dominican Republic" ? "DR" : c}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipOn: { backgroundColor: T.rose, borderColor: T.rose },
  chipText: { fontSize: 12, fontWeight: "700", color: T.ink },
  chipTextOn: { color: T.white },
  locked: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  lockedText: { fontSize: 12, fontWeight: "700", color: T.ink, maxWidth: 220 },
});
