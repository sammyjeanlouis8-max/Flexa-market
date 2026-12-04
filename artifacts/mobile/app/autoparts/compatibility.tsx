import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchAutopartsGarage,
  fetchAutopartsListing,
  fetchAutopartsSearch,
} from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsCompatibilityScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ listingId?: string }>();
  const listingId = params.listingId;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [listingTitle, setListingTitle] = useState<string | null>(null);
  const [vehicleLabel, setVehicleLabel] = useState<string | null>(null);
  const [matches, setMatches] = useState<Array<{ id: number; title: string; price?: number; currency?: string }>>([]);
  const [emptyGarage, setEmptyGarage] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setEmptyGarage(false);
    const [item, garage] = await Promise.all([
      listingId ? fetchAutopartsListing(listingId, { token }).catch(() => null) : Promise.resolve(null),
      fetchAutopartsGarage({ token }).catch(() => []),
    ]);
    const vehicles = Array.isArray(garage) ? garage : (garage as any)?.vehicles || [];
    setListingTitle(item?.title || null);
    const primary = vehicles[0];
    if (!primary) {
      setEmptyGarage(true);
      setMatches([]);
      setVehicleLabel(null);
      return;
    }
    setVehicleLabel(`${primary.year || ""} ${primary.make || ""} ${primary.model || ""}`.trim());
    const res = await fetchAutopartsSearch(
      {
        oem: item?.oemNumber || undefined,
        q: item?.title || undefined,
        vehicleMake: primary.make,
        vehicleModel: primary.model,
        vehicleYear: primary.year,
        limit: 20,
      },
      { token },
    ).catch(() => ({ listings: [] as any[] }));
    const listings = (res as any).listings || [];
    setMatches(
      listings.map((m: any) => ({
        id: Number(m.id),
        title: String(m.title || ""),
        price: m.price,
        currency: m.currency,
      })),
    );
  }, [listingId, token]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: any) => setError(e?.message || t("autoparts_loadError") || "Could not load"))
      .finally(() => setLoading(false));
  }, [load, t]);

  return (
    <AutopartsShell
      title={t("autoparts_compatibility") || "Compatibility"}
      subtitle={
        t("autoparts_compatibilitySub") || "Check parts against your garage vehicle."
      }
    >
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : emptyGarage ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{t("autoparts_emptyGarageTitle") || "Empty garage"}</Text>
          <Text style={styles.emptyBody}>
            {t("autoparts_emptyGarageBody") || "Add a vehicle to filter compatible parts."}
          </Text>
        </View>
      ) : (
        <>
          {listingTitle ? (
            <Text style={styles.info}>
              {t("autoparts_checkingFor") || "Product:"} <Text style={styles.strong}>{listingTitle}</Text>
            </Text>
          ) : null}
          {vehicleLabel ? (
            <Text style={styles.meta}>
              {t("autoparts_usingVehicle") || "Vehicle:"} {vehicleLabel}
            </Text>
          ) : null}
          {!matches.length ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>{t("autoparts_noCompatible") || "No compatible results"}</Text>
              <Text style={styles.emptyBody}>
                {t("autoparts_noCompatibleBody") ||
                  "No compatible parts found for this vehicle yet."}
              </Text>
            </View>
          ) : (
            matches.map((m) => (
              <Pressable
                key={m.id}
                style={styles.card}
                onPress={() => router.push(`/autoparts/product/${m.id}` as any)}
              >
                <Text style={styles.title}>{m.title}</Text>
              </Pressable>
            ))
          )}
        </>
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  error: { color: "#b91c1c", fontSize: 13 },
  info: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    padding: 12,
    marginBottom: 10,
    color: T.ink,
    fontSize: 13,
  },
  strong: { fontWeight: "800" },
  meta: { color: T.muted, fontSize: 12, marginBottom: 12 },
  empty: {
    alignItems: "center",
    padding: 24,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    backgroundColor: T.white,
    gap: 8,
  },
  emptyTitle: { fontWeight: "800", color: T.ink },
  emptyBody: { color: T.muted, fontSize: 12, textAlign: "center", lineHeight: 17 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 14 },
});
