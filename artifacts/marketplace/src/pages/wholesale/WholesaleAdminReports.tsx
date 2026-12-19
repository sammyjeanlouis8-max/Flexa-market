import { useEffect, useState } from "react";
import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";
import { fetchWholesaleAdminReports } from "@/lib/wholesaleApi";

export default function WholesaleAdminReports() {
  const [items, setItems] = useState<Array<{ title: string; meta: string; badge?: string }>>([]);
  const [stats, setStats] = useState<Array<{ label: string; value: string | number }>>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchWholesaleAdminReports()
      .then((data) => {
        setStats([
          { label: "Open disputes", value: data.overview.openDisputes },
          { label: "Total disputes", value: data.overview.totalDisputes },
          { label: "Open reports", value: data.overview.openReports ?? 0 },
          { label: "Total reports", value: data.overview.totalReports ?? 0 },
        ]);
        const disputeItems = data.disputes.map((d) => ({
          title: `Dispute #${d.id} · order ${d.orderId}`,
          meta: d.reason,
          badge: d.status,
        }));
        const reportItems = (data.reports || []).map((r) => ({
          title: `Report #${r.id}`,
          meta: r.reason,
          badge: r.status,
        }));
        setItems([...disputeItems, ...reportItems]);
        if (data.note && disputeItems.length === 0 && reportItems.length === 0) {
          setError(data.note);
        }
      })
      .catch((e) => setError(e?.message || "Failed"));
  }, []);

  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminReports"
      subtitleKey="wholesale.adminReportsSub"
      requireAuth
      requireAdmin
      stats={stats}
      items={items}
      emptyTitle="No admin reports yet"
      emptyBody={error || "Live moderation metrics appear when available. Fabricated chat totals are not shown."}
    />
  );
}
