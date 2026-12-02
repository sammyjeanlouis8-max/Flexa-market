import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleNotifications() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.notificationsTitle"
      requireAuth
      items={[]}
      emptyTitle="No wholesale alerts"
      emptyBody="Live notifications from chats and depot activity appear in your Flexa inbox when available."
    />
  );
}
