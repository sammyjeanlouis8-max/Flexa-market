import React from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { useAuth } from "@/context/AuthContext";
import {
  MARKETPLACE_ALL_COUNTRIES,
  isMarketplaceAllCountries,
  useMarketplace,
} from "@/context/MarketplaceContext";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { beautyTheme as T } from "@/lib/beautyTheme";
import {
  beautySelectableCountries,
  canBrowseAllBeautyCountries,
} from "@/lib/beautyBrowseCountry";
import { useScreenText } from "@/hooks/useScreenText";

/**
 * Country chips for Séduire Beauty.
 * Shown only to Super Admin and admins assigned more than one country.
 * Shoppers, moderators, and single-country admins stay on their market.
 */
export function BeautyCountryPicker({
  value,
  onChange,
}: {
  value?: string;
  onChange: (country: string) => void;
}) {
  const tr = useScreenText();
  const { user } = useAuth();
  const { setCountry } = useMarketplace();
  if (!canBrowseAllBeautyCountries(user)) return null;

  const countries = beautySelectableCountries(user);
  const active = (value || "").trim();
  const allOn = isMarketplaceAllCountries(active) || active === "__ALL__" || !active;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      testID="beauty-country-chips"
    >
      <Pressable
        testID="beauty-country-all"
        style={[styles.chip, allOn && styles.chipOn]}
        onPress={() => {
          onChange(MARKETPLACE_ALL_COUNTRIES);
          void setCountry(MARKETPLACE_ALL_COUNTRIES);
        }}
      >
        <Text style={[styles.chipText, allOn && styles.chipTextOn]}>{tr("🌍 All")}</Text>
      </Pressable>
      {countries.map((country) => {
        const stored = country === "United States" ? "USA" : country;
        const on = !allOn && (
          active.toLowerCase() === country.toLowerCase()
          || active.toLowerCase() === stored.toLowerCase()
        );
        return (
          <Pressable
            key={country}
            testID={`beauty-country-${country.replace(/\s+/g, "-").toLowerCase()}`}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => {
              onChange(stored);
              void setCountry(stored);
            }}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>
              {COUNTRY_FLAGS[country] || COUNTRY_FLAGS[stored] ? `${COUNTRY_FLAGS[country] || COUNTRY_FLAGS[stored]} ` : ""}
              {country === "Dominican Republic" ? "DR" : country === "USA" ? tr("United States") : country}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8, marginBottom: 10, paddingRight: 8 },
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
});
