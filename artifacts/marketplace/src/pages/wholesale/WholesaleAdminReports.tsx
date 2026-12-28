import { useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchWholesaleAdminReports } from "@/lib/wholesaleApi";
import { WholesaleAdminList } from "./WholesaleAdminList";

export default function WholesaleAdminReports() {
  const [page, setPage] = useState(1);
  const { t } = useTranslation();
  return (
    <WholesaleAdminList
      titleKey="wholesale.adminReports"
      subtitleKey="wholesale.adminReportsSub"
      load={() => fetchWholesaleAdminReports(page)}
      pagination={{
        page, setPage,
        pages: data => Math.max(1, Math.ceil(Math.max(
          data.overview.totalDisputes, data.overview.totalReports,
        ) / (data.pageSize || 100))),
      }}
      stats={({ overview }) => [
        { label: t("wholesale.openDisputes"), value: overview.openDisputes },
        { label: t("wholesale.totalDisputes"), value: overview.totalDisputes },
        { label: t("wholesale.openReports"), value: overview.openReports },
        { label: t("wholesale.totalReports"), value: overview.totalReports },
      ]}
      items={({ disputes, reports }) => [
        ...disputes.map(d => ({
          title: `Dispute #${d.id} · order ${d.orderId}`, meta: d.reason, badge: d.status,
        })),
        ...reports.map(r => ({
          title: `Report #${r.id}`, meta: r.reason, badge: r.status,
        })),
      ]}
      emptyTitle="No reports or disputes on this page"
      emptyBody="New reports and disputes appear here."
    />
  );
}
