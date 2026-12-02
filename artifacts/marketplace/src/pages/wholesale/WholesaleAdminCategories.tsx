import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleAdminCategories() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminCategories"
      subtitleKey="wholesale.adminSubtitle"
      requireAuth={true}
      items={[]}
      emptyTitle="No admin category stats"
      emptyBody="Category administration uses live catalog data. Fake category counts are removed."
    />
  );
}
