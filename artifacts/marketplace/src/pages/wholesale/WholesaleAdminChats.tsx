import { useEffect, useState } from "react";
import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";
import { fetchWholesaleAdminChats } from "@/lib/wholesaleApi";

export default function WholesaleAdminChats() {
  const [items, setItems] = useState<Array<{ title: string; meta: string; href?: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchWholesaleAdminChats()
      .then((rows) =>
        setItems(
          rows.map((r) => ({
            title: `Chat #${r.id}`,
            meta: `${r.lastMessage || "—"} · buyer ${r.buyerId} / seller ${r.sellerId}`,
            href: `/messages/${r.id}`,
          })),
        ),
      )
      .catch((e) => setError(e?.message || "Failed"));
  }, []);

  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminChats"
      subtitleKey="wholesale.adminSubtitle"
      requireAuth
      requireAdmin
      items={items}
      emptyTitle="No wholesale chats"
      emptyBody={error || "Live wholesale conversations appear here. Fake chat samples are not shown."}
    />
  );
}
