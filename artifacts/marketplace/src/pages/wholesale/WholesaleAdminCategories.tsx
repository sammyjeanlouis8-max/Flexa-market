import { useState } from "react";
import { fetchWholesaleAdminCategories } from "@/lib/wholesaleApi";
import { WholesaleAdminList } from "./WholesaleAdminList";

export default function WholesaleAdminCategories() {
  const [page, setPage] = useState(1);
  return (
    <WholesaleAdminList
      titleKey="wholesale.adminCategories"
      subtitleKey="wholesale.adminSubtitle"
      load={() => fetchWholesaleAdminCategories(page)}
      pagination={{ page, setPage, pages: data => data.rows.length ? page + Number(data.hasMore) : Math.max(1, page - 1) }}
      items={({ rows }) => rows.map(r => ({
        title: r.category,
        meta: `${r.active} active`,
      }))}
      emptyTitle="No admin category stats"
      emptyBody="No category activity has been recorded."
    />
  );
}
