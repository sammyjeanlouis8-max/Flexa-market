import { useEffect, useState } from "react";
import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";
import { fetchWholesaleAdminSellers } from "@/lib/wholesaleApi";

export default function WholesaleAdminSellers() {
  const [items, setItems] = useState<Array<{ title: string; meta: string; badge?: string; href?: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchWholesaleAdminSellers()
      .then((rows) =>
        setItems(
          rows.map((r) => ({
            title: r.sellerName || `Seller #${r.sellerId}`,
            meta: `${r.warehouses} warehouses · ${r.verificationStatus}`,
            badge: r.verified > 0 ? "verified" : "pending",
            href: `/wholesale/admin/warehouses`,
          })),
        ),
      )
      .catch((e) => setError(e?.message || "Failed"));
  }, []);

  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminSellers"
      title="Admin · sellers"
      requireAuth
      requireAdmin
      items={items}
      emptyTitle="No seller queue"
      emptyBody={error || "Verified wholesale sellers from live warehouse review will appear here. Demo seller cards are not shown."}
    />
  );
}
