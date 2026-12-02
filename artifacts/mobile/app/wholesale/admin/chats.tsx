import { useLanguage } from "@/context/LanguageContext";
import React from "react";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";

export default function WholesaleAdminChatsScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleSimplePage
      title={t("wholesale_adminChats")}
      subtitle={t("wholesale_adminSubtitle")}
      items={[]}
      empty={t("wholesale_adminChatsEmpty") || "No flagged wholesale chats"}
      emptyBody={
        t("wholesale_adminChatsEmptyBody") ||
        "Moderation queues will list reported wholesale conversations here. Fake chat samples are not shown."
      }
    />
  );
}
