import { fetchWholesaleAdminCountries } from "@/lib/wholesaleApi";
import { WholesaleAdminList } from "./WholesaleAdminList";

export default function WholesaleAdminCountries() {
  return (
    <WholesaleAdminList
      titleKey="wholesale.adminCountries"
      subtitleKey="wholesale.adminCountriesSub"
      load={fetchWholesaleAdminCountries}
      items={rows => rows.map(r => ({
        title: r.country,
        meta: `${r.products} products · ${r.warehouses} warehouses · ${r.verified} verified`,
        badge: r.verified > 0 ? "live" : undefined,
      }))}
      emptyTitle="No country metrics yet"
      emptyBody="No warehouse data is available for this region."
    />
  );
}
