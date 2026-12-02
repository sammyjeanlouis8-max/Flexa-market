import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleDisputes() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.disputesTitle"
      subtitleKey="wholesale.disputesSubtitle"
      requireAuth={true}
      items={[]}
      emptyTitle="No open disputes"
      emptyBody="Dispute records appear here only when submitted. Demo disputes are not shown."
    />
  );
}
