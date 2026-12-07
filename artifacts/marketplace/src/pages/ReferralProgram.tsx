import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import {
  Copy, Share2, Wallet, Users, Trophy, ChevronRight, Loader2, RefreshCw,
} from "lucide-react";

type ReferralMe = {
  currency: string;
  totalEarned: number;
  available: number;
  pending: number;
  paid: number;
  code: string | null;
  inviteUrl: string;
  referrals: number;
  points: number;
  rank: number;
  qualifiedSales?: number;
  payoutMode: "stripe" | "web" | "unavailable";
  leaderboard: { id: string; name: string; referrals: number; points: number }[];
};

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD" }).format(amount);
  } catch {
    return `$${(Number(amount) || 0).toFixed(2)}`;
  }
}

export default function ReferralProgramPage() {
  const { t } = useTranslation();
  const { token, isLoading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [data, setData] = useState<ReferralMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetch("/api/referral/me", { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.error || "Failed");
        return body as ReferralMe;
      })
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Failed");
        setData(null);
      })
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    if (!authLoading && !token) {
      setLocation("/auth/login");
      return;
    }
    if (token) load();
  }, [authLoading, token, setLocation, load]);

  const onCopy = async () => {
    if (!data?.code) return;
    try {
      await navigator.clipboard.writeText(data.code);
      setToast(t("referral.codeCopied", { defaultValue: "Code copied" }));
    } catch {
      setToast(data.code);
    }
  };

  const onShare = async () => {
    if (!data?.inviteUrl) return;
    if (navigator.share) {
      await navigator.share({ url: data.inviteUrl, text: data.inviteUrl });
    } else {
      await navigator.clipboard.writeText(data.inviteUrl);
      setToast(t("referral.linkCopied", { defaultValue: "Invite link copied" }));
    }
  };

  const onPayout = async () => {
    if (!token || !data) return;
    setPayoutLoading(true);
    try {
      const res = await fetch("/api/referral/payout", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ idempotencyKey: `web-${Date.now()}` }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Payout failed");
      setToast(t("referral.payoutOk", { defaultValue: "Payout submitted" }));
      load();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Payout failed");
    } finally {
      setPayoutLoading(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center" data-testid="referral-web-loading">
        <Loader2 className="h-8 w-8 animate-spin text-[#146744]" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="max-w-lg mx-auto px-4 py-10 text-center space-y-3">
        <p className="text-sm text-red-600 font-semibold">{error}</p>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2 h-11 px-4 rounded-xl bg-[#146744] text-white text-sm font-bold"
        >
          <RefreshCw className="h-4 w-4" /> {t("common.retry", { defaultValue: "Retry" })}
        </button>
      </div>
    );
  }

  if (!data) return null;

  const payoutDisabled =
    payoutLoading || data.available <= 0 || data.payoutMode === "unavailable";

  return (
    <div className="max-w-lg mx-auto px-4 py-6 space-y-3 pb-24" data-testid="referral-web-dashboard">
      <h1 className="text-2xl font-bold text-[#13251D]">
        {t("referral.earnings", { defaultValue: "Referral earnings" })}
      </h1>

      <section className="rounded-[18px] bg-[#146744] p-5 text-white space-y-2">
        <p className="text-sm text-[#DDEFE5]">
          {t("referral.available", { defaultValue: "Available" })}
        </p>
        <p className="text-4xl font-bold" data-testid="referral-web-available">
          {money(data.available, data.currency)}
        </p>
        <p className="text-sm text-[#DDEFE5]">
          {t("referral.totalEarned", { defaultValue: "Total earned" })}:{" "}
          {money(data.totalEarned, data.currency)}
        </p>
        <button
          type="button"
          disabled={payoutDisabled}
          onClick={() => void onPayout()}
          data-testid="referral-web-payout"
          className="mt-3 inline-flex items-center gap-2 min-h-11 px-4 rounded-[10px] bg-white text-[#146744] text-sm font-bold disabled:opacity-50"
        >
          <Wallet className="h-4 w-4" />
          {payoutLoading
            ? "…"
            : data.payoutMode === "web"
              ? t("referral.payoutOnWeb", { defaultValue: "Request payout on website" })
              : t("referral.requestPayout", { defaultValue: "Request payout" })}
        </button>
        {data.payoutMode === "web" && (
          <p className="text-[11px] text-[#DDEFE5]">
            {t("referral.haitiWebNote", {
              defaultValue: "Haiti / web-only countries: payouts are fulfilled on flexamarket.com (no Wallet restore).",
            })}
          </p>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2.5">
        {[
          [t("referral.pending", { defaultValue: "Pending" }), money(data.pending, data.currency)],
          [t("referral.paid", { defaultValue: "Paid out" }), money(data.paid, data.currency)],
          [t("referral.count", { defaultValue: "Referrals" }), String(data.referrals)],
          [t("referral.rank", { defaultValue: "Your rank" }), `#${data.rank}`],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl bg-white border p-3.5">
            <p className="text-xs text-[#65736C]">{label}</p>
            <p className="text-xl font-bold text-[#13251D] mt-1">{value}</p>
          </div>
        ))}
      </div>

      <section className="rounded-[14px] bg-white border p-4 space-y-2">
        <p className="font-bold text-[#13251D]">
          {t("referral.inviteFriends", { defaultValue: "Invite friends" })}
        </p>
        <p className="text-xs text-[#65736C]">
          {t("referral.yourCode", { defaultValue: "Your referral code" })}
        </p>
        <p className="text-2xl font-bold text-[#146744]" data-testid="referral-web-code">
          {data.code || "—"}
        </p>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={() => void onCopy()}
            className="flex-1 min-h-11 rounded-[10px] border border-[#146744] text-[#146744] text-sm font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Copy className="h-4 w-4" /> {t("common.copy", { defaultValue: "Copy" })}
          </button>
          <button
            type="button"
            onClick={() => void onShare()}
            className="flex-1 min-h-11 rounded-[10px] bg-[#146744] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Share2 className="h-4 w-4" /> {t("common.share", { defaultValue: "Share" })}
          </button>
        </div>
      </section>

      <Link
        href="/referral/history"
        className="flex items-center justify-between rounded-[14px] bg-white border p-4"
        data-testid="referral-web-history"
      >
        <span className="font-bold text-[#13251D]">
          {t("referral.commissionHistory", { defaultValue: "Referral history" })}
        </span>
        <ChevronRight className="h-4 w-4 text-[#146744]" />
      </Link>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="font-bold text-[#13251D] flex items-center gap-1.5">
            <Trophy className="h-4 w-4 text-[#146744]" />
            {t("referral.leaderboard", { defaultValue: "Top referrers" })}
          </p>
          <Link href="/leaderboard" className="text-sm font-semibold text-[#146744]">
            {t("common.seeAll", { defaultValue: "See all" })} ›
          </Link>
        </div>
        <p className="text-xs text-[#65736C]">
          {t("referral.yourPoints", { defaultValue: "Your points" })}: {data.points}
        </p>
        {data.leaderboard.map((item, index) => (
          <div
            key={item.id}
            className="flex items-center gap-3 rounded-xl bg-white border p-3"
          >
            <span className="font-bold text-[#146744] w-6">{index + 1}</span>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-[#13251D] truncate">{item.name}</p>
              <p className="text-xs text-[#65736C]">
                <Users className="inline h-3 w-3" /> {item.referrals} · {item.points} pts
              </p>
            </div>
          </div>
        ))}
      </div>

      {toast && (
        <p className="fixed bottom-20 left-1/2 -translate-x-1/2 bg-[#13251D] text-white text-xs font-semibold px-3 py-2 rounded-full">
          {toast}
        </p>
      )}
    </div>
  );
}
