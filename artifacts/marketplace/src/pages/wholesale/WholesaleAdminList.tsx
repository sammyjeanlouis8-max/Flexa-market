import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { WholesaleSimplePage, type SimpleItem } from "./WholesaleSimplePage";

type ListProps<T> = {
  titleKey: string;
  subtitleKey: string;
  emptyTitle: string;
  emptyBody: string;
  load: () => Promise<T>;
  items: (data: T) => SimpleItem[];
  stats?: (data: T) => Array<{ label: string; value: number }>;
  pagination?: { page: number; setPage: (page: number) => void; pages: (data: T) => number };
};

export function WholesaleAdminList<T>(props: ListProps<T>) {
  const { user, isLoading } = useAuth();
  const { t } = useTranslation();
  const { pagination } = props;
  const page = pagination?.page ?? 1;
  const query = useQuery({
    queryKey: ["wholesale-admin-list", props.titleKey, user?.id, page],
    queryFn: () => props.load(),
    enabled: !isLoading && canAccessWholesaleAdmin(user),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const data = query.isSuccess ? query.data : undefined;
  const pages = pagination && data !== undefined ? pagination.pages(data) : 1;
  const correctingPage = data !== undefined && page > pages;
  const setPage = pagination?.setPage;
  useEffect(() => {
    if (correctingPage) setPage?.(pages);
  }, [correctingPage, pages, setPage]);
  return (
    <WholesaleSimplePage
      requireAuth
      requireAdmin
      titleKey={props.titleKey}
      subtitleKey={props.subtitleKey}
      items={data !== undefined ? props.items(data) : []}
      stats={data !== undefined ? props.stats?.(data) : undefined}
      emptyTitle={props.emptyTitle}
      emptyBody={props.emptyBody}
      actions={pagination && !correctingPage && (page > 1 || pages > 1) && (
        <div className="flex items-center gap-4">
          <button className="min-h-11 disabled:opacity-40" disabled={page <= 1}
            onClick={() => pagination.setPage(page - 1)}>{t("common.previous", "Previous")}</button>
          <span>{page}</span>
          <button className="min-h-11 disabled:opacity-40" disabled={page >= pages}
            onClick={() => pagination.setPage(page + 1)}>{t("common.next", "Next")}</button>
        </div>
      )}
    >
      {query.isError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900">
          {t("wholesale.adminLoadFailed")}
          <button className="ml-3 min-h-11 font-semibold underline" onClick={() => void query.refetch()}>
            {t("common.retry", "Retry")}
          </button>
        </div>
      ) : query.isPending || correctingPage ? (
        <p role="status" className="py-6 text-sm">{t("common.loading", "Loading…")}</p>
      ) : null}
    </WholesaleSimplePage>
  );
}
