import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleSellerAvailability() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.availabilityTitle"
      subtitleKey="wholesale.availabilitySubtitle"
      requireAuth={true}
      items={[]}
      emptyTitle="No availability alerts"
      emptyBody="Stock alerts appear from real inventory changes. Placeholder alerts are removed."
    />
  );
}
