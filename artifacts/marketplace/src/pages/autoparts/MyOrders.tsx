import { useEffect, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchMyAutopartsOrders,
  fetchStoreAutopartsOrders,
  formatAutopartsPrice,
  type AutopartsOrder,
} from "@/lib/autopartsApi";

export default function AutopartsMyOrdersPage() {
  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell title="Orders">
        <Body />
      </AutopartsShell>
    </AutopartsPageGate>
  );
}

function Body() {
  const { t } = useTranslation();
  const search = useSearch();
  const [rows, setRows] = useState<AutopartsOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const paidBanner = search.includes("paid=1");
  const storeScope = search.includes("scope=store");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (storeScope ? fetchStoreAutopartsOrders() : fetchMyAutopartsOrders())
      .then((list) => {
        if (!cancelled) {
          setRows(list);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setRows([]);
          setError(e.message || "Error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [storeScope]);

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>;
  }
  if (error) {
    return <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error} />;
  }
  if (rows.length === 0) {
    return (
      <AutopartsEmpty
        title={t("autoparts.emptyOrdersTitle", { defaultValue: "No orders yet" })}
        body={t("autoparts.emptyOrdersBody", {
          defaultValue: "Buy a part from a store listing to see orders here.",
        })}
        action={
          <Link href="/autoparts/categories" className="text-sm font-semibold text-[hsl(152,45%,35%)]">
            {t("autoparts.tabProducts", { defaultValue: "Products" })}
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      {paidBanner ? (
        <p className="rounded-xl border border-[hsl(152,40%,80%)] bg-[hsl(152,40%,96%)] px-3 py-2 text-xs font-semibold text-[hsl(152,45%,28%)]">
          {t("autoparts.paymentPendingVerify", {
            defaultValue: "Payment submitted — open an order to verify status.",
          })}
        </p>
      ) : null}
      {rows.map((o) => (
        <Link
          key={o.id}
          href={`/autoparts/orders/${o.id}`}
          className="block rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-bold">#{o.id}</p>
              <p className="mt-0.5 text-[11px] uppercase tracking-wide text-[hsl(152,45%,32%)]">
                {o.status} · {o.paymentStatus} · {o.fulfillmentMode}
              </p>
            </div>
            <p className="text-sm font-extrabold text-[hsl(152,45%,32%)]">
              {formatAutopartsPrice(o.total ?? o.totalMinor / 100, o.currency)}
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}
