/**
 * Compact emerald trust strip under the PDP gallery.
 * Only shows policy-backed benefits — never fabricates unsupported commercial claims.
 */
import { Feather } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import colors from "@/constants/colors";
import { useScreenText } from "@/hooks/useScreenText";

export type EmeraldBenefit = {
  key: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  title: string;
  subtitle?: string;
};

type Props = {
  /** Seller / shipping-derived flags from the listing payload */
  hasLocalShipping?: boolean;
  hasReturns?: boolean;
  hasSecureCheckout?: boolean;
  extra?: EmeraldBenefit[];
};

export function buildDefaultPdpBenefits(input: {
  hasLocalShipping?: boolean;
  hasReturns?: boolean;
  hasSecureCheckout?: boolean;
}): EmeraldBenefit[] {
  const items: EmeraldBenefit[] = [];
  if (input.hasSecureCheckout !== false) {
    items.push({
      key: "secure",
      icon: "shield",
      title: "Secure",
      subtitle: undefined,
    });
  }
  if (input.hasLocalShipping) {
    items.push({
      key: "local",
      icon: "truck",
      title: "Shipping",
      subtitle: undefined,
    });
  }
  if (input.hasReturns) {
    items.push({
      key: "returns",
      icon: "refresh-cw",
      title: "Returns",
      subtitle: undefined,
    });
  }
  // Buyer protection always available as platform policy (not a fake guarantee).
  items.push({
    key: "protect",
    icon: "check-circle",
    title: "Protected",
    subtitle: undefined,
  });
  return items.slice(0, 3);
}

export function EmeraldBenefitsStrip({
  hasLocalShipping,
  hasReturns,
  hasSecureCheckout = true,
  extra,
}: Props) {
  const tr = useScreenText();
  const benefits = useMemo(() => {
    const base = buildDefaultPdpBenefits({
      hasLocalShipping,
      hasReturns,
      hasSecureCheckout,
    });
    return [...base, ...(extra || [])].slice(0, 3);
  }, [hasLocalShipping, hasReturns, hasSecureCheckout, extra]);

  if (!benefits.length) return null;

  return (
    <View style={styles.strip} testID="pdp-emerald-benefits-strip" accessibilityRole="summary">
      {benefits.map((b, i) => (
        <View key={b.key} style={[styles.cell, i > 0 && styles.cellBorder]}>
          <Feather name={b.icon} size={14} color="#FFFFFF" />
          <View style={styles.textCol}>
            <Text style={styles.title} numberOfLines={1}>
              {tr(b.title)}
            </Text>
            {b.subtitle ? (
              <Text style={styles.sub} numberOfLines={1}>
                {b.subtitle}
              </Text>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    alignItems: "stretch",
    backgroundColor: colors.flexaEmerald,
    paddingVertical: 7,
    paddingHorizontal: 4,
  },
  cell: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 5,
    minHeight: 32,
  },
  cellBorder: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: "rgba(255,255,255,0.28)",
  },
  textCol: { flex: 1, minWidth: 0 },
  title: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  sub: { color: "rgba(255,255,255,0.82)", fontSize: 9, fontWeight: "600", marginTop: 1 },
});
