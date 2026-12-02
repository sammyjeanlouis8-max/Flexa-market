import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleSellerProfile() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.profileTitle"
      subtitleKey="wholesale.profileSubtitle"
      requireAuth
      items={[]}
      emptyTitle="Seller profile incomplete"
      emptyBody="Public company details come from your seller settings — sample company names are not shown."
    />
  );
}
