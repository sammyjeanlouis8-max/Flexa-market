import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleSellerHours() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.hoursTitle"
      subtitleKey="wholesale.hoursSubtitle"
      requireAuth
      items={[]}
      emptyTitle="Depot hours not set"
      emptyBody="Set pickup windows from warehouse settings. Sample schedules are not shown."
    />
  );
}
