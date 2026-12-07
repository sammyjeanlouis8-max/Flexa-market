import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { Loader2 } from "lucide-react";

export default function ReferralHistoryPage() {
  const { t } = useTranslation();
  const { token, isLoading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [signups, setSignups] = useState<any[]>([]);

  useEffect(() => {
    if (!authLoading && !token) {
      setLocation("/auth/login");
      return;
    }
    if (!token) return;
    fetch("/api/referral/history", { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.error || "Failed");
        setCommissions(body.commissions || []);
        setSignups(body.signups || []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed"))
      .finally(() => setLoading(false));
  }, [authLoading, token, setLocation]);

  if (loading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#146744]" />
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-6 space-y-4" data-testid="referral-web-history-page">
      <h1 className="text-xl font-bold text-[#13251D]">
        {t("referral.commissionHistory", { defaultValue: "Referral history" })}
      </h1>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <section className="space-y-2">
        <h2 className="font-semibold">Commissions</h2>
        {commissions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No commissions yet</p>
        ) : (
          commissions.map((c) => (
            <div key={c.id} className="rounded-xl border bg-white p-3">
              <p className="font-bold text-[#146744]">
                ${Number(c.amount).toFixed(2)} · {c.status}
              </p>
              <p className="text-xs text-muted-foreground">
                {c.cycleMonth} · {new Date(c.createdAt).toLocaleString()}
              </p>
            </div>
          ))
        )}
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Signups</h2>
        {signups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No referrals yet</p>
        ) : (
          signups.map((s) => (
            <div key={s.id} className="rounded-xl border bg-white p-3">
              <p className="font-semibold">
                {s.referredName} · +{s.pointsAwarded} pts
              </p>
              <p className="text-xs text-muted-foreground">
                {s.status} · {new Date(s.createdAt).toLocaleString()}
              </p>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
