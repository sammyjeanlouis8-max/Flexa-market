import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleSellerMedia() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.mediaTitle"
      subtitleKey="wholesale.mediaSubtitle"
      requireAuth={true}
      items={[]}
      emptyTitle="No media library yet"
      emptyBody="Product photos from your listings will appear here. Fabricated image counts are removed."
    />
  );
}
