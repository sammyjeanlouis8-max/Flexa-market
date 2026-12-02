import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleDeals() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.dealsTitle"
      subtitleKey="wholesale.dealsSubtitle"
      requireAuth
      items={[]}
      emptyTitle="No tracked deals"
      emptyBody="Wholesale deals close in chat. Flexa does not invent paid deal histories from conversations."
    />
  );
}
