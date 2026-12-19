import { useState } from "react";
import { fetchWholesaleAdminChats } from "@/lib/wholesaleApi";
import { WholesaleAdminList } from "./WholesaleAdminList";

export default function WholesaleAdminChats() {
  const [page, setPage] = useState(1);
  return (
    <WholesaleAdminList
      titleKey="wholesale.adminChats"
      subtitleKey="wholesale.adminSubtitle"
      load={() => fetchWholesaleAdminChats(page)}
      pagination={{ page, setPage, pages: data => data.rows.length ? page + Number(data.hasMore) : Math.max(1, page - 1) }}
      items={({ rows }) => rows.map(r => ({
        title: `Chat #${r.id}`,
        meta: `${r.lastMessage || "—"} · buyer ${r.buyerId} / seller ${r.sellerId}`,
        href: `/messages/${r.id}`,
      }))}
      emptyTitle="No wholesale chats"
      emptyBody="New wholesale conversations appear here."
    />
  );
}
