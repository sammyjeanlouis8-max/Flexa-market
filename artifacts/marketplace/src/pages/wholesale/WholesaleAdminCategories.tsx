import { useEffect, useState } from "react";
import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";
import { fetchWholesaleAdminCategories } from "@/lib/wholesaleApi";

export default function WholesaleAdminCategories() {
  const [items, setItems] = useState<Array<{ title: string; meta: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchWholesaleAdminCategories()
      .then((rows) =>
        setItems(
          rows.map((r) => ({
            title: r.category,
            meta: `${r.active} active`,
          })),
        ),
      )
      .catch((e) => setError(e?.message || "Failed"));
  }, []);

  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminCategories"
      subtitleKey="wholesale.adminSubtitle"
      requireAuth
      requireAdmin
      items={items}
      emptyTitle="No admin category stats"
      emptyBody={error || "Category administration uses live catalog data. Fake category counts are removed."}
    />
  );
}
