import { useAuth } from "@/contexts/auth";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";
import { fetchWholesaleAdminFlags } from "@/lib/wholesaleApi";

export default function WholesaleAdminFlags() {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const [page, setPage] = useState(1);
  const flags = useQuery({
    queryKey: ["wholesale-admin-flags", user?.id, page],
    enabled: !isLoading && canAccessWholesaleAdmin(user),
    staleTime: 0,
    gcTime: 0,
    queryFn: ({ signal }) => fetchWholesaleAdminFlags(page, signal),
    retry: false,
  });
  const goBack = flags.isSuccess && page > 1 && flags.data.products.length === 0;
  useEffect(() => {
    if (goBack) setPage(page - 1);
  }, [goBack, page]);
  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminFlags"
      subtitleKey="wholesale.adminFlagsSub"
      requireAdmin
      items={flags.data?.products.map(p => ({
        title: p.title,
        meta: [!p.images.length && t("wholesale.missingPhoto", "Missing photo"),
          !p.warehouseId && t("wholesale.missingWarehouse", "Missing warehouse")].filter(Boolean).join(" · "),
        href: `/wholesale/products/${p.id}`,
      }))}
      emptyTitle={t("wholesale.noFlags", "No flagged products")}
      actions={(page > 1 || flags.data?.hasMore) && (
        <div className="flex items-center gap-4">
          <button className="min-h-11 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("common.previous", "Previous")}</button>
          <span>{page}</span>
          <button className="min-h-11 disabled:opacity-40" disabled={!flags.data?.hasMore} onClick={() => setPage(page + 1)}>{t("common.next", "Next")}</button>
        </div>
      )}
    >
      {flags.isPending || goBack ? <p role="status">{t("common.loading", "Loading…")}</p> : flags.isError ? (
        <p role="alert">{t("wholesale.flagsError", "Could not load flagged products.")}{" "}
          <button className="underline" onClick={() => void flags.refetch()}>{t("common.retry", "Retry")}</button>
        </p>
      ) : null}
    </WholesaleSimplePage>
  );
}
