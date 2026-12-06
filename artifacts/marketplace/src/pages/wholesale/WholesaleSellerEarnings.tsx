import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell, WholesaleStat } from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleSellerEarnings, formatMoney } from "@/lib/wholesaleApi";

/** Paid-order revenue only — never invent chat GMV. */
export default function WholesaleSellerEarnings() {
  const { t } = useTranslation();
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchWholesaleSellerEarnings>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchWholesaleSellerEarnings()
      .then(setData)
      .catch((e) => setError(e?.message || "Failed"));
  }, []);

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.earningsPaidTitle", { defaultValue: "Paid order revenue" })}
        subtitle={t("wholesale.earningsPaidSubtitle", {
          defaultValue: "Totals from verified paid wholesale orders only — not chat estimates.",
        })}
      >
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        {!data ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : data.deals.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.paidOrders", { defaultValue: "Paid orders" })}
            body={data.note || t("wholesale.adminLiveEmpty", { defaultValue: "No rows from live APIs yet." })}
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
              <WholesaleStat
                label={t("wholesale.value", { defaultValue: "Value" })}
                value={formatMoney(data.estimatedTotal, data.currency || "USD")}
              />
              <WholesaleStat
                label={t("wholesale.connectPayouts", { defaultValue: "Connect payouts" })}
                value={data.payoutsClaimed ? "Claimed" : "Not claimed"}
              />
            </div>
            <p className="text-xs text-muted-foreground">{data.note}</p>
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
