/**
 * Restaurant owner identity — premium UI + existing API / ownership.
 * Photo uploads only (no key text fields). OTA-safe (no new native deps).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import {
  RestaurantIdentityForm,
  type IdentityPayload,
} from "@/components/restaurant/RestaurantIdentityForm";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getApiBase } from "@/lib/api";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import { fetchKycStatus } from "@/lib/kycApi";
import { fetchRestaurants } from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function OwnerIdentityScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { rid, next } = useLocalSearchParams<{ rid?: string; next?: string }>();

  const ridNum = Number(rid) || 0;
  const [restaurantId, setRestaurantId] = useState(ridNum > 0 ? ridNum : 0);
  const [identityStatus, setIdentityStatus] = useState<string>("");
  const [canReuseKyc, setCanReuseKyc] = useState(false);
  const [reuseKyc, setReuseKyc] = useState(false);
  const [shellErr, setShellErr] = useState<string | null>(null);
  const [shellMsg, setShellMsg] = useState<string | null>(null);
  const [forceResubmit, setForceResubmit] = useState(false);

  const tt = (key: string, fallback?: string) => {
    const v = t(key);
    if (v && v !== key) return v;
    return fallback || key;
  };

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const fromParam = Number(rid) || 0;
    void fetchRestaurants({ mine: true }, { token })
      .then((list) => {
        if (cancelled) return;
        const match =
          fromParam > 0
            ? list.find((r) => r.id === fromParam) ?? null
            : list.length === 1
              ? list[0]
              : null;
        if (match?.id) {
          setRestaurantId(match.id);
          setIdentityStatus(String(match.identityStatus || ""));
          setShellErr(null);
          return;
        }
        setRestaurantId(0);
        setIdentityStatus("");
        setShellErr(
          tt(
            "restaurant_identityNeedRestaurant",
            "Open Identity from your Owner dashboard for the correct restaurant.",
          ),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setShellErr(
            tt(
              "restaurant_identityNeedRestaurant",
              "Open this page from your restaurant Owner dashboard.",
            ),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rid, token]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void fetchKycStatus({ token })
      .then((s) => {
        if (cancelled) return;
        const approved = String(s.status || "").toLowerCase() === "approved";
        const eligible = !!(s as any).identityEligible || !!(s as any).canReuseAcrossModules;
        setCanReuseKyc(approved || eligible);
        setReuseKyc(false);
      })
      .catch(() => {
        if (!cancelled) {
          setCanReuseKyc(false);
          setReuseKyc(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  function pickCountry(_field: "residence" | "issuing", callback: (c: string) => void) {
    const title = tt("restaurant_selectCountry", "Select country");
    const cancel = {
    text: tt("common_cancel", "Cancel"),
    style: "cancel" as const,
    onPress: () => {},
  };
    const primary = SUPPORTED_COUNTRIES.slice(0, 8).map((c) => ({
      text: c,
      onPress: () => callback(c),
    }));
    Alert.alert(title, undefined, [
      ...primary,
      {
        text: tt("restaurant_moreCountries", "More…"),
        onPress: () => {
          Alert.alert(
            title,
            undefined,
            SUPPORTED_COUNTRIES.slice(8).map((c) => ({
              text: c,
              onPress: () => callback(c),
            })).concat([cancel]),
          );
        },
      },
      cancel,
    ]);
  }

  async function submitReuse() {
    if (!token || !restaurantId || !canReuseKyc) return;
    setShellErr(null);
    setShellMsg(null);
    const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/identity`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reuseMarketKyc: true, privacyAccepted: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setReuseKyc(false);
      setCanReuseKyc(false);
      throw new Error(
        data.error || tt("restaurant_identitySubmitFailed", "Market KYC reuse failed — upload ID photos"),
      );
    }
    setShellMsg(tt("restaurant_identityApproved", "Identity verified"));
    router.replace({
      pathname: next === "food-safety" ? "/restaurant/owner/food-safety" : "/restaurant/owner",
      params: { rid: String(restaurantId) },
    } as any);
  }

  async function submitUpload(payload: IdentityPayload) {
    if (!token) throw new Error("Sign in required");
    if (!restaurantId) {
      throw new Error(
        tt(
          "restaurant_identityNeedRestaurant",
          "Missing restaurant — open Identity from Owner dashboard.",
        ),
      );
    }
    setShellErr(null);
    setShellMsg(null);

    if (reuseKyc && canReuseKyc) {
      await submitReuse();
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90_000);
    try {
      const fd = new FormData();
      fd.append("privacyAccepted", "true");
      fd.append("legalName", payload.legalName);
      fd.append("countryOfResidence", payload.countryOfResidence);
      fd.append("documentIssuingCountry", payload.documentIssuingCountry);
      fd.append("documentType", payload.documentType);
      const appendPhoto = (field: string, photo: { uri: string; name: string; mimeType: string }) => {
        fd.append(field, {
          uri: photo.uri,
          name: photo.name,
          type: photo.mimeType,
        } as any);
      };
      appendPhoto("documentFront", payload.front);
      if (payload.back) appendPhoto("documentBack", payload.back);
      appendPhoto("selfie", payload.selfie);

      const response = await fetch(`${getApiBase()}/restaurants/${restaurantId}/identity`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: fd,
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data.error || tt("restaurant_identitySubmitFailed", "Identity submit failed"),
        );
      }

      const status = String(data.identity?.status ?? data.status ?? "").toLowerCase();
      if (status === "approved" || status === "verified") {
        setShellMsg(tt("restaurant_identityApproved", "Identity verified"));
      } else if (
        status === "pending_review" ||
        status === "under_review" ||
        status === "processing"
      ) {
        setShellMsg(tt("restaurant_identitySubmitted", "Identity submitted for review"));
      } else if (status === "rejected") {
        throw new Error(
          tt("restaurant_identityRejected", "Identity was rejected — upload clearer photos."),
        );
      } else {
        throw new Error(
          tt("restaurant_identityUnknownStatus", "Unknown identity status from server"),
        );
      }

      router.replace({
        pathname: next === "food-safety" ? "/restaurant/owner/food-safety" : "/restaurant/owner",
        params: { rid: String(restaurantId) },
      } as any);
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") {
        throw new Error(tt("restaurant_identityTimeout", "Upload timed out — try again"));
      }
      throw e;
    } finally {
      clearTimeout(timeout);
    }
  }

  const statusLc = String(identityStatus || "").toLowerCase();
  const showPendingPanel =
    !forceResubmit &&
    (statusLc === "pending_review" ||
      statusLc === "under_review" ||
      statusLc === "processing" ||
      statusLc === "verified");

  return (
    <RestaurantShell
      title={tt("restaurant_identityVerification", "Identity verification")}
      subtitle={tt("restaurant_identityVerificationSubtitle", "")}
    >
      {shellErr ? <Text style={styles.err}>{shellErr}</Text> : null}
      {shellMsg ? <Text style={styles.msg}>{shellMsg}</Text> : null}
      {!restaurantId ? (
        <Text style={styles.err}>
          {tt(
            "restaurant_identityNeedRestaurant",
            "Open Identity from your Owner dashboard for the correct restaurant.",
          )}
        </Text>
      ) : showPendingPanel ? (
        <View style={styles.reuseCard} testID="restaurant-identity-status-panel">
          <Text style={styles.reuseText}>
            {statusLc === "verified"
              ? tt("restaurant_identityApproved", "Identity verified")
              : tt(
                  "restaurant_identityUnderReview",
                  "Identity submitted — Flexa staff is reviewing your documents.",
                )}
          </Text>
          <Text style={styles.reuseHint}>
            {tt(
              "restaurant_identityPendingNext",
              "You can continue food safety while staff reviews your ID.",
            )}
          </Text>
          <Pressable
            testID="restaurant-identity-continue-owner"
            style={styles.reuseBtn}
            onPress={() =>
              router.replace({
                pathname:
                  next === "food-safety" ? "/restaurant/owner/food-safety" : "/restaurant/owner",
                params: { rid: String(restaurantId) },
              } as any)
            }
          >
            <Text style={styles.reuseBtnText}>
              {next === "food-safety"
                ? tt("restaurant_continueFoodSafety", "Continue food safety")
                : tt("restaurant_backToOwner", "Back to Owner dashboard")}
            </Text>
          </Pressable>
          {statusLc !== "verified" ? (
            <Pressable
              testID="restaurant-identity-resubmit"
              onPress={() => setForceResubmit(true)}
              style={{ marginTop: 8 }}
            >
              <Text style={styles.link}>
                {tt("restaurant_resubmitIdentity", "Replace documents")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <RestaurantIdentityForm
          initialName={user?.name || ""}
          initialCountry={user?.country || ""}
          t={tt}
          onSelectCountry={pickCountry}
          onOpenPrivacy={() => {
            Alert.alert(
              tt("restaurant_privacyTerms", "Privacy terms"),
              tt(
                "restaurant_identityPrivacyStrict",
                "Your identity documents and selfie are strictly confidential. They are securely stored and accessible only to authorized Flexa Market verification staff. They will never appear on your public profile.",
              ),
            );
          }}
          onSubmit={async (payload) => {
            await submitUpload(payload);
          }}
          reuseSlot={
            canReuseKyc ? (
              <View style={styles.reuseCard}>
                <Pressable
                  testID="restaurant-identity-reuse-kyc"
                  style={styles.reuseRow}
                  onPress={() => setReuseKyc((v) => !v)}
                >
                  <Text style={{ fontSize: 18 }}>{reuseKyc ? "☑" : "☐"}</Text>
                  <Text style={styles.reuseText}>
                    {tt("restaurant_reuseMarketKyc", "Reuse verified Flexa identity")}
                  </Text>
                </Pressable>
                {reuseKyc ? (
                  <Pressable
                    testID="restaurant-identity-reuse-submit"
                    style={styles.reuseBtn}
                    onPress={() => {
                      void submitReuse().catch((e) =>
                        setShellErr(e instanceof Error ? e.message : tr("Reuse failed")),
                      );
                    }}
                  >
                    <Text style={styles.reuseBtnText}>
                      {tt("restaurant_submitIdentity", "Submit identity")}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.reuseHint}>
                    {tt(
                      "restaurant_reuseOptional",
                      "Optional shortcut — leave unchecked to upload ID photos below.",
                    )}
                  </Text>
                )}
              </View>
            ) : (
              <View style={styles.warnBox} testID="restaurant-identity-kyc-warn">
                <Text style={styles.warnTitle}>
                  {tt("restaurant_marketKycNotApproved", "Market KYC is not approved")}
                </Text>
                <Text style={styles.warnBody}>
                  {tt(
                    "restaurant_uploadIdInstead",
                    "Upload your government ID and a live selfie below to continue.",
                  )}
                </Text>
                <Pressable
                  testID="restaurant-identity-open-market-kyc"
                  onPress={() => router.push("/kyc" as any)}
                >
                  <Text style={styles.link}>
                    {tt("restaurant_openMarketKyc", "Open Market KYC")}
                  </Text>
                </Pressable>
              </View>
            )
          }
        />
      )}
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  err: { color: "#B91C1C", fontWeight: "700", marginBottom: 8, paddingHorizontal: 4 },
  msg: { color: T.accent, fontWeight: "700", marginBottom: 8, paddingHorizontal: 4 },
  reuseCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E0E6E2",
    padding: 12,
    gap: 8,
  },
  reuseRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  reuseText: { flex: 1, fontSize: 14, color: "#111813", fontWeight: "600" },
  reuseHint: { fontSize: 12, color: "#647067" },
  reuseBtn: {
    backgroundColor: "#087D32",
    borderRadius: 11,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  reuseBtnText: { color: "#fff", fontWeight: "800" },
  warnBox: {
    backgroundColor: "#FFF7ED",
    borderRadius: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FDBA74",
    gap: 6,
  },
  warnTitle: { fontSize: 14, fontWeight: "800", color: "#9A3412" },
  warnBody: { fontSize: 13, color: "#7C2D12", lineHeight: 18 },
  link: { color: "#087D32", fontWeight: "800", fontSize: 13 },
});
