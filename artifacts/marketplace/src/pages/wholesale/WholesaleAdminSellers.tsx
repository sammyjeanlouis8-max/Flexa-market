import { useState } from "react";
import { fetchWholesaleAdminSellers } from "@/lib/wholesaleApi";
import { WholesaleAdminList } from "./WholesaleAdminList";

export default function WholesaleAdminSellers() {
  const [page, setPage] = useState(1);
  return (
    <WholesaleAdminList
      titleKey="wholesale.adminSellers"
      subtitleKey="wholesale.adminSubtitle"
      load={() => fetchWholesaleAdminSellers(page)}
      pagination={{ page, setPage, pages: data => data.rows.length ? page + Number(data.hasMore) : Math.max(1, page - 1) }}
      items={({ rows }) => rows.map(r => ({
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
