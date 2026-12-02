import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleAdminCountries() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminCountries"
      subtitleKey="wholesale.adminCountriesSub"
      requireAuth={true}
      items={[]}
      emptyTitle="No country metrics yet"
      emptyBody="Country availability is managed from live warehouse verification — not demo numbers."
    />
  );
}
