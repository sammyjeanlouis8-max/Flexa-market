import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { tr } from "@/i18n/nativeScreens";

export type ModuleReviewBannerProps = {
  status?: string | null;
  reviewStatus?: string | null;
  autoApproveAt?: string | null;
  rejectionReason?: string | null;
  testID?: string;
};

function isUnderReview(status?: string | null, reviewStatus?: string | null): boolean {
  const s = String(reviewStatus || status || "").toLowerCase();
  return s === "under_review" || s === "submitted" || s === "pending";
}

function isRejected(status?: string | null, reviewStatus?: string | null): boolean {
  return String(reviewStatus || status || "").toLowerCase() === "rejected";
}

/**
 * Seller-facing “An revizyon” / rejection banner with auto-approve ETA.
 * Survives refresh because status + autoApproveAt come from the API.
 */
export function ModuleReviewBanner({
  status,
  reviewStatus,
  autoApproveAt,
  rejectionReason,
  testID = "module-review-banner",
}: ModuleReviewBannerProps) {
  const { t } = useLanguage();

  const underReview = isUnderReview(status, reviewStatus);
  const rejected = isRejected(status, reviewStatus);

  const etaLabel = useMemo(() => {
    if (!underReview || !autoApproveAt) return null;
    const due = new Date(autoApproveAt);
    if (Number.isNaN(due.getTime())) return null;
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(due);
    } catch {
      return due.toISOString();
    }
  }, [underReview, autoApproveAt]);

  if (!underReview && !rejected) return null;

  if (rejected) {
    return (
      <View style={[styles.card, styles.rejected]} testID={testID}>
        <Text style={styles.title}>{t("moduleReview_rejected") || "Rejected"}</Text>
        <Text style={styles.body}>
          {rejectionReason || t("moduleReview_rejectedBody") || "This publication was rejected by moderation."}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.card, styles.review]} testID={testID}>
      <Text style={styles.title}>{t("moduleReview_underReview") || "Under review"}</Text>
      <Text style={styles.body}>
        {etaLabel
          ? tr(t, "moduleReview_autoApproveEta", { time: etaLabel })
          : t("moduleReview_underReviewBody") || "Customers cannot see this until review finishes."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    borderWidth: 1,
  },
  review: {
    backgroundColor: "#FFF7ED",
    borderColor: "#FDBA74",
  },
  rejected: {
    backgroundColor: "#FFF1F2",
    borderColor: "#FECDD3",
  },
  title: {
    fontSize: 14,
    fontWeight: "800",
    color: "#9A3412",
    marginBottom: 4,
  },
  body: {
    fontSize: 12,
    lineHeight: 17,
    color: "#7C2D12",
  },
});
