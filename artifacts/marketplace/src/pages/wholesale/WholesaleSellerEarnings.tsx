import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell, WholesaleStat } from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleSellerEarnings, formatMoney } from "@/lib/wholesaleApi";

/** Paid-order revenue only — never invent chat GMV. */
export default function WholesaleSellerEarnings() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { data, isError, refetch } = useQuery({
    queryKey: ["wholesale-seller-earnings", user?.id],
    enabled: !!user,
    queryFn: () => fetchWholesaleSellerEarnings(),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.earningsPaidTitle", { defaultValue: "Paid order revenue" })}
        subtitle={t("wholesale.earningsPaidSubtitle", {
          defaultValue: "Totals from verified paid wholesale orders only — not chat estimates.",
        })}
      >
        {isError ? (
          <p role="alert" className="text-sm text-red-600">
            {t("wholesale.adminLoadFailed")}{" "}
            <button className="underline" onClick={() => void refetch()}>{t("common.retry", "Retry")}</button>
          </p>
        ) : !data ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : data.deals.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.paidOrders", { defaultValue: "Paid orders" })}
            body={t("wholesale.noPaidSales")}
            action={
              <Link href="/wholesale/orders" className="text-sm font-semibold underline">
                {t("wholesale.openLabel", { defaultValue: "Open" })} orders
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <WholesaleStat
                label={t("wholesale.paidOrders", { defaultValue: "Paid orders" })}
                value={data.closedDeals}
              />
              {data.totals.map(group => (
                <WholesaleStat
                  key={group.currency}
                  label={`${group.currency} · ${group.orderCount} ${t("wholesale.paidOrders")}`}
                  value={formatMoney(group.total, group.currency)}
                />
              ))}
              <WholesaleStat
                label="Stripe Connect"
                value={t(data.connectReady ? "wholesale.connectActive" : "wholesale.connectInactive")}
              />
            </div>
            <p className="text-sm text-muted-foreground">{t("wholesale.earningsBasis")}</p>
            {data.closedDeals > data.deals.length && (
              <p className="text-sm font-semibold">{t("wholesale.recentOrders")} · {data.deals.length} / {data.closedDeals}</p>
            )}
            <div className="space-y-2">
              {data.deals.map((d) => (
                <Link
                  key={d.id}
                  href={`/wholesale/orders/${d.id}`}
                  className="flex items-center justify-between rounded-xl border border-border/70 bg-white px-4 py-3 text-sm dark:bg-[hsl(152,16%,12%)]"
                >
                  <div>
                    <p className="font-semibold">{d.publicRef}</p>
                    <p className="text-xs text-muted-foreground">
                      {d.status} · {d.fulfillmentMode || "—"}
                    </p>
                  </div>
                  <p className="font-bold">{formatMoney(d.total, d.currency)}</p>
                </Link>
              ))}
            </div>
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
