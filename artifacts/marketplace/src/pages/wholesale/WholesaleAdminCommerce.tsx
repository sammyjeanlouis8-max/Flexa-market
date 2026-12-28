import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { formatMoney } from "@/lib/wholesaleApi";

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export default function WholesaleAdminCommerce() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ["wholesale-admin-commerce", user?.id],
    enabled: canAccessWholesaleAdmin(user),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/wholesale/admin/commerce", { headers: authHeaders(), signal });
      if (!res.ok) throw new Error("Commerce unavailable");
      const json = await res.json();
      if (!json.orders || !json.quotations || !json.payments || !json.disputes) throw new Error("Incomplete commerce metrics");
      return json;
    },
  });

  return (
    <WholesalePageGate requireAuth requireAdmin>
      <WholesaleShell title="Admin commerce control" subtitle="Quotations, payments, orders, disputes">
        {isPending && <p role="status">{t("common.loading", "Loading…")}</p>}
        {isError && <p role="alert" className="text-sm text-red-600">
          {t("wholesale.adminLoadFailed")}{" "}
          <button className="underline" onClick={() => void refetch()}>{t("common.retry", "Retry")}</button>
        </p>}
        {!isError && data && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Quotes", data.quotations?.total],
                ["Payments paid", data.payments?.paid],
                ["Orders", data.orders?.total],
                ["Open disputes", data.disputes?.open],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
                  <p className="text-xs uppercase text-muted-foreground">{label}</p>
                  <p className="mt-1 text-2xl font-extrabold">{value ?? 0}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{data.auditNote}</p>
            <div className="rounded-xl border border-border/70 p-4">
              <h3 className="text-sm font-bold">Recent payments</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {(data.recentPayments || []).map((p: any) => (
                  <li key={p.id} className="flex justify-between gap-3">
                    <span>{p.publicRef} · {p.status} · {p.method || "—"}</span>
                    <span className="font-semibold">{formatMoney(p.amount, p.currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
