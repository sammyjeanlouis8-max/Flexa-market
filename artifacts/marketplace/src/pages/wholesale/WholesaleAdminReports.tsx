import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleAdminReports() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminReports"
      subtitleKey="wholesale.adminReportsSub"
      requireAuth={true}
      items={[]}
      emptyTitle="No admin reports yet"
      emptyBody="Live moderation metrics appear when available. Fabricated chat totals are not shown."
    />
  );
}
