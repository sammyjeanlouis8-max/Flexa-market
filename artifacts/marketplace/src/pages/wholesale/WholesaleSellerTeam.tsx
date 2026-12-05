import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleSellerTeam() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.teamTitle"
      subtitleKey="wholesale.teamSubtitle"
      requireAuth={true}
      items={[]}
      emptyTitle="No team members yet"
      emptyBody="Team management will list real staff accounts when enabled. Placeholder members are removed."
    />
  );
}
