import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import {
  Coins,
  ShoppingCart,
  CreditCard,
  RotateCcw,
  Users,
} from "lucide-react";
import {
  metrics,
  money,
  total,
  rate,
  parseRate,
  note,
  caption,
  type Rule,
  type Report,
} from "../../../../lib/finance/commissions";
const url = "/api/admin/commissions";
function Editor({
  rule,
  refresh,
}: {
  rule: Rule;
  refresh: () => Promise<unknown>;
}) {
  const [value, set] = useState(rate(rule.bps));
  const [enabled, toggle] = useState(rule.enabled);
  const bps = parseRate(value);
  const save = useMutation({
    mutationFn: () =>
      apiFetch(url, {
        method: "PUT",
        body: JSON.stringify({
          scope: rule.scope,
          version: rule.version,
          enabled,
          bps,
        }),
      }),
    onSuccess: async () => {
      await refresh();
    },
  });
  return (
    <form
      className="border-t py-4 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (bps !== null && !save.isPending) save.mutate();
      }}
    >
      <strong>{rule.label}</strong>
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          className="w-20"
          aria-label={rule.label + " pousantaj"}
          inputMode="decimal"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
        %
        <label className="flex gap-2 p-2">
          <input
            type="checkbox"
            aria-label={rule.label + " aktif"}
            className="accent-green-700"
            checked={enabled}
            onChange={(e) => toggle(e.target.checked)}
          />
          Aktif
        </label>
        <Button
          className="bg-green-700 ml-auto text-white"
          disabled={
            bps === null ||
            save.isPending ||
            (bps === rule.bps && enabled === rule.enabled)
          }
        >
          Sove
        </Button>
      </div>
      {value && bps === null && (
        <p role="alert">Ant 0 ak 100, jiska 2 desimal.</p>
      )}
      {save.isError && <p role="alert">{save.error.message}</p>}
    </form>
  );
}
export default function AdminCommissions() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const allowed =
    !!user &&
    !["support", "moderator"].includes(user.role ?? "") &&
    (user.isSuperAdmin || user.role === "superadmin");
  const { data, isError, refetch } = useQuery({
    queryKey: [url, user?.id, page],
    queryFn: () => apiFetch<Report>(url + "?page=" + page),
    enabled: !!allowed,
    retry: false,
  });
  if (!allowed) return null;
  if (isError)
    return (
      <div role="alert">
        Chajman echwe. <Button onClick={() => refetch()}>Eseye ankò</Button>
      </div>
    );
  if (!data) return <p role="status">Ap chaje…</p>;
  return (
    <main className="p-4 md:p-7 space-y-5">
      <div className="flex items-center gap-3">
        <Coins className="text-green-700" size={32} />
        <h1 className="text-2xl font-bold">Komisyon ak frè</h1>
        <Button variant="outline" className="ml-auto" onClick={() => refetch()}>
          Rechaje
        </Button>
      </div>
      <p>{caption}</p>
      <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
        {metrics.map(([key, label, color], i) => {
          const Icon = [ShoppingCart, Coins, CreditCard, RotateCcw, Users][i];
          return (
            <Card
              key={key}
              style={{ background: color }}
              className="p-4 text-slate-900"
            >
              <Icon size={20} />
              {label}
              <div className="font-bold text-xl">
                {total(data.transactions, key)}
              </div>
            </Card>
          );
        })}
      </div>
      <div className="grid xl:grid-cols-[22rem_minmax(0,1fr)] gap-4">
        <Card className="p-4">
          <h2 className="font-bold">Komisyon pa modil</h2>
          <p className="text-sm my-3">{note}</p>
          {data.rules.map((rule) => (
            <Editor
              key={rule.scope + rule.version}
              rule={rule}
              refresh={refetch}
            />
          ))}
        </Card>
        <Card className="p-4 min-w-0 overflow-auto">
          <h2 className="font-bold">Tranzaksyon</h2>
          {!data.transactions.length ? (
            <p>Pa gen tranzaksyon.</p>
          ) : (
            <table className="text-sm w-full text-left whitespace-nowrap">
              <thead>
                <tr>
                  {[
                    "Modil / ID",
                    "Dat",
                    "Estati",
                    "%",
                    ...metrics.map((m) => m[1]),
                  ].map((h) => (
                    <th key={h} className="p-2">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.transactions.map((t) => (
                  <tr className="border-t" key={t.module + t.id}>
                    <th className="p-2">
                      {t.module} #{t.id}
                    </th>
                    <td>{new Date(t.date).toLocaleDateString()}</td>
                    <td className="px-2">{t.status}</td>
                    <td>{rate(t.bps) || "—"}</td>
                    {metrics.map(([key]) => (
                      <td className="p-2" key={key}>
                        {money(t[key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="flex gap-3 items-center mt-4">
            <Button
              variant="outline"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Anvan
            </Button>
            {page}
            <Button
              variant="outline"
              disabled={!data.more}
              onClick={() => setPage(page + 1)}
            >
              Apre
            </Button>
          </div>
        </Card>
      </div>
      <Card className="p-4">
        <h2 className="font-bold mb-3">Dènye chanjman yo</h2>
        {!data.history.length && "Pa gen chanjman."}
        {data.history.map((h) => (
          <p key={h.scope + h.version} className="border-t py-2">
            {new Date(h.changed_at).toLocaleString()} ·{" "}
            {data.rules.find((r) => r.scope === h.scope)?.label} · {rate(h.bps)}
            % · {h.enabled ? "Aktif" : "Inaktif"} · Admin #{h.actor}
          </p>
        ))}
      </Card>
    </main>
  );
}
