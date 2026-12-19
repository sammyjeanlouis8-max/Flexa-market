import { fetchWholesaleAdminChats } from "@/lib/wholesaleApi";
import { WholesaleAdminList } from "./WholesaleAdminList";

export default function WholesaleAdminChats() {
  return (
    <WholesaleAdminList
      titleKey="wholesale.adminChats"
      subtitleKey="wholesale.adminSubtitle"
      load={fetchWholesaleAdminChats}
      items={rows => rows.map(r => ({
        title: `Chat #${r.id}`,
        meta: `${r.lastMessage || "—"} · buyer ${r.buyerId} / seller ${r.sellerId}`,
        href: `/messages/${r.id}`,
      }))}
      emptyTitle="No wholesale chats"
      emptyBody="New wholesale conversations appear here."
    />
  );
}
