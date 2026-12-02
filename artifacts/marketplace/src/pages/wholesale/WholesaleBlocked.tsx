import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleBlocked() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.blockedTitle"
      subtitleKey="wholesale.blockedSubtitle"
      requireAuth
      items={[]}
      emptyTitle="No blocked sellers"
      emptyBody="Sellers you block from wholesale chat appear here. Demo block lists are not shown."
    />
  );
}