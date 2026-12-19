import { fetchWholesaleAdminCategories } from "@/lib/wholesaleApi";
import { WholesaleAdminList } from "./WholesaleAdminList";

export default function WholesaleAdminCategories() {
  return (
    <WholesaleAdminList
      titleKey="wholesale.adminCategories"
      subtitleKey="wholesale.adminSubtitle"
      load={fetchWholesaleAdminCategories}
      items={rows => rows.map(r => ({
        title: r.category,
        meta: `${r.active} active`,
      }))}
      emptyTitle="No admin category stats"
      emptyBody="No category activity has been recorded."
    />
  );
}
