import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleAdminChats() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminChats"
      subtitleKey="wholesale.adminSubtitle"
      requireAuth
      items={[]}
      emptyTitle="No flagged wholesale chats"
      emptyBody="Moderation queues will list reported wholesale conversations here. Fake chat samples are not shown."
    />
  );
}
