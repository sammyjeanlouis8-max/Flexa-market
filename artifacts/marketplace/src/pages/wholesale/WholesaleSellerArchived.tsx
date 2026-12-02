import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleSellerArchived() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.archivedTitle"
      subtitleKey="wholesale.archivedSubtitle"
      requireAuth
      items={[]}
      emptyTitle="No archived listings"
      emptyBody="Archived depot stock will appear here when you archive a live listing."
    />
  );
}
