import { useLanguage } from "@/context/LanguageContext";
import React from "react";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";

export default function WholesaleNotificationsScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleSimplePage
      title={t("wholesale_notificationsTitle")}
      subtitle={t("wholesale_notificationsSubtitle")}
      items={[]}
      empty={t("wholesale_noAlerts") || "No wholesale alerts"}
      emptyBody={
        t("wholesale_noAlertsBody") ||
        "Live notifications from chats and depot activity appear in your Flexa inbox when available."
      }
    />
  );
}
