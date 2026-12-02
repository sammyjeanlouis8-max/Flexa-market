import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleSellerReviews() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.reviewsTitle"
      subtitleKey="wholesale.reviewsSubtitle"
      requireAuth
      items={[]}
      emptyTitle="No reviews yet"
      emptyBody="Buyer reviews will appear here when available. Placeholder ratings are not shown."
    />
  );
}
