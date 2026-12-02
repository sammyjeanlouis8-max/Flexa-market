import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleSellerDocuments() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.documentsTitle"
      subtitleKey="wholesale.documentsSubtitle"
      requireAuth
      items={[]}
      emptyTitle="No documents yet"
      emptyBody="Verification and depot documents you upload will appear here. Fake invoices are not shown."
    />
  );
}
