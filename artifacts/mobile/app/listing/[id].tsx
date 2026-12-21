import PremiumListingDetail from "@/components/listing/PremiumListingDetail";

export default function ListingDetailScreen() {
  return (
    <PremiumListingDetail
      shareUrlFor={(listingId) => `https://flexamarket.com/api/og/${listingId}`}
    />
  );
}
