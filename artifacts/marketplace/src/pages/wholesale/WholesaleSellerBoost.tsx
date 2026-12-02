import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleSellerBoost() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.boostTitle"
      subtitleKey="wholesale.boostSubtitle"
      requireAuth
      items={[]}
      emptyTitle="No active boosts"
      emptyBody="Featured boost campaigns for your depot listings will appear here. Demo boost rows are not shown."
    />
  );
}
