import { fetchWholesaleAdminSellers } from "@/lib/wholesaleApi";
import { WholesaleAdminList } from "./WholesaleAdminList";

export default function WholesaleAdminSellers() {
  return (
    <WholesaleAdminList
      titleKey="wholesale.adminSellers"
      subtitleKey="wholesale.adminSubtitle"
      load={fetchWholesaleAdminSellers}
      items={rows => rows.map(r => ({
        title: r.sellerName || `Seller #${r.sellerId}`,
        meta: `${r.warehouses} warehouses · ${r.verificationStatus}`,
        badge: r.verified > 0 ? "verified" : "pending",
        href: `/wholesale/admin/warehouses`,
      }))}
      emptyTitle="No seller queue"
      emptyBody="No sellers are awaiting review."
    />
  );
}
