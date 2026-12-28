/**
 * Compact currency selector for seller price fields.
 * Shows local publication currency + optional USD on the right of a price input.
 */
import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type StyleProp, type ViewStyle } from "react-native";
import {
  currencySelectorOptions,
  defaultCurrencyForCountry,
} from "@/lib/flexaCurrency";

type Props = {
  country: string | null | undefined;
  currency: string;
  onCurrencyChange: (code: string) => void;
  amount: string;
  onAmountChange: (value: string) => void;
  placeholder?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  inputProps?: Omit<TextInputProps, "value" | "onChangeText" | "placeholder" | "keyboardType">;
  /** When true, changing currency does not rewrite the amount (platform rule). */
  preserveAmountOnSwitch?: boolean;
};

export function CurrencyPriceField({
  country,
  currency,
  onCurrencyChange,
  amount,
  onAmountChange,
  placeholder = "0",
  testID,
  style,
  inputProps,
}: Props) {
  const options = currencySelectorOptions(country);
  const active = currency || defaultCurrencyForCountry(country);

  return (
    <View style={[styles.wrap, style]} testID={testID || "currency-price-field"}>
      <TextInput
        {...inputProps}
        style={[styles.input, inputProps?.style]}
        value={amount}
        onChangeText={(v) => onAmountChange(v.replace(/[^0-9.]/g, ""))}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
        keyboardType="decimal-pad"
        testID={testID ? `${testID}-amount` : "currency-amount"}
      />
      <View style={styles.selector} testID={testID ? `${testID}-selector` : "currency-selector"}>
        {options.map((opt) => {
          const on = active === opt.code;
          return (
            <Pressable
              key={opt.code}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Currency ${opt.code}`}
              style={[styles.chip, on && styles.chipOn]}
              onPress={() => {
                // Never auto-convert the numeric amount when switching currency.
                onCurrencyChange(opt.code);
              }}
              testID={`currency-opt-${opt.code}`}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{opt.code}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    backgroundColor: "#fff",
    overflow: "hidden",
    minHeight: 44,
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: "600",
    color: "#0F172A",
  },
  selector: {
    flexDirection: "row",
    alignItems: "center",
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: "#E2E8F0",
    paddingHorizontal: 4,
    gap: 2,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
  },
  chipOn: {
    backgroundColor: "#0F172A",
  },
  chipText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.3,
  },
  chipTextOn: {
    color: "#fff",
  },
});
