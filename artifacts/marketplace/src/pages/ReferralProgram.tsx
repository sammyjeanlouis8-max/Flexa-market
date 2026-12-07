import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import {
  Copy, Share2, Users, Trophy, ChevronRight, Loader2, RefreshCw,
  CreditCard, Landmark, CheckCircle2, X,
} from "lucide-react";

type PayoutMethod = "stripe" | "fm_card";

type ReferralMe = {
  currency: string;
  totalEarned: number;
  available: number;
  availableMinor?: number;
  pending: number;
  paid: number;
  minPayout?: number;
  minPayoutMinor?: number;
  code: string | null;
  inviteUrl: string;
  referrals: number;
  points: number;
  rank: number;
  qualifiedSales?: number;
  payoutMode: "stripe" | "web" | "unavailable";
  payoutMethods?: PayoutMethod[];
  stripeConnectReady?: boolean;
  connectOnboardUrl?: string;
  cashOutUrl?: string;
  leaderboard: { id: string; name: string; referrals: number; points: number }[];
};

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD" }).format(amount);
  } catch {
    return `$${(Number(amount) || 0).toFixed(2)}`;
  }
}

type Step = "idle" | "pick" | "amount" | "confirm" | "success";

export default function ReferralProgramPage() {
  const { t } = useTranslation();
  const { token, isLoading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [data, setData] = useState<ReferralMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [method, setMethod] = useState<PayoutMethod | null>(null);
  const [amountInput, setAmountInput] = useState("");
  const [successRef, setSuccessRef] = useState<string | null>(null);
  const [successAmount, setSuccessAmount] = useState<number | null>(null);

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

  const methods = useMemo((): PayoutMethod[] => {
    if (data?.payoutMethods?.length) return data.payoutMethods;
    // Haiti + all web: always show both when API omits (do not auto-block Stripe).
    return ["stripe", "fm_card"];
  }, [data?.payoutMethods]);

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

  const openPayoutSheet = () => {
    if (!data || data.available <= 0) return;
    setMethod(null);
    setAmountInput(String(data.available.toFixed(2)));
    setSuccessRef(null);
    setSuccessAmount(null);
    setStep("pick");
  };

  const closeSheet = () => {
    if (payoutLoading) return;
    setStep("idle");
    setMethod(null);
  };

  const selectMethod = (m: PayoutMethod) => {
    setMethod(m);
    if (m === "stripe" && data && !data.stripeConnectReady) {
      // Still allow selection — Stripe verifies eligibility; onboard if needed.
      setStep("amount");
      return;
    }
    setStep("amount");
  };

  const amountMinor = useMemo(() => {
    const n = Math.round(parseFloat(amountInput || "0") * 100);
    return Number.isFinite(n) ? n : 0;
  }, [amountInput]);

  const goConfirm = () => {
    if (!data || !method) return;
    const min = data.minPayoutMinor ?? 500;
    if (amountMinor < min) {
      setToast(
        t("referral.belowMinimum", {
          defaultValue: "Minimum payout is {{amount}}",
          amount: money((data.minPayout ?? min / 100), data.currency),
        }),
      );
      return;
    }
    if (amountMinor > (data.availableMinor ?? Math.round(data.available * 100))) {
      setToast(t("referral.amountExceeds", { defaultValue: "Amount exceeds available commission" }));
      return;
    }
    setStep("confirm");
  };

  const submitPayout = async () => {
    if (!token || !data || !method) return;
    setPayoutLoading(true);
    try {
      const res = await fetch("/api/referral/payout", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          method,
          amountMinor,
          idempotencyKey: `web-${method}-${Date.now()}`,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (body.code === "REFERRAL_CONNECT_REQUIRED" && body.connectOnboardUrl) {
          setToast(
            t("referral.connectRequired", {
              defaultValue: "Complete Stripe Connect onboarding first. You can use FM Card instead.",
            }),
          );
          setStep("pick");
          return;
        }
        throw new Error(body.error || "Payout failed");
      }
      setSuccessRef(body.paymentRef || body.stripeTransferId || `REF-${body.id}`);
      setSuccessAmount(Number(body.amount) || amountMinor / 100);
      setStep("success");
      load();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Payout failed");
      setStep("pick");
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

  return (
    <div className="max-w-lg mx-auto px-4 py-6 space-y-3 pb-24" data-testid="referral-web-dashboard">
      <div className="flex items-center gap-3">
        <img src="/flexa-logo-v2.png" alt="Flexa Market" className="h-9 w-9 rounded-lg object-contain" />
        <h1 className="text-2xl font-bold text-[#13251D]">
          {t("referral.earnings", { defaultValue: "Referral earnings" })}
        </h1>
      </div>

      <section className="rounded-[18px] bg-gradient-to-br from-[#0F5132] via-[#146744] to-[#1A8A5C] p-5 text-white space-y-2 shadow-sm">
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
          disabled={data.available <= 0}
          onClick={openPayoutSheet}
          data-testid="referral-web-payout"
          className="mt-3 inline-flex items-center gap-2 min-h-11 px-4 rounded-[10px] bg-white text-[#146744] text-sm font-bold disabled:opacity-50"
        >
          {t("referral.requestPayout", { defaultValue: "Request payout" })}
        </button>
      </section>

      <div className="grid grid-cols-2 gap-2.5">
        {[
          [t("referral.pending", { defaultValue: "Pending" }), money(data.pending, data.currency)],
          [t("referral.paid", { defaultValue: "Paid out" }), money(data.paid, data.currency)],
          [t("referral.count", { defaultValue: "Referrals" }), String(data.referrals)],
          [t("referral.rank", { defaultValue: "Your rank" }), `#${data.rank}`],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl bg-white border border-[#E4EBE7] p-3.5">
            <p className="text-xs text-[#65736C]">{label}</p>
            <p className="text-xl font-bold text-[#13251D] mt-1">{value}</p>
          </div>
        ))}
      </div>

      <section className="rounded-[14px] bg-white border border-[#E4EBE7] p-4 space-y-2">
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
        className="flex items-center justify-between rounded-[14px] bg-white border border-[#E4EBE7] p-4"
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
            className="flex items-center gap-3 rounded-xl bg-white border border-[#E4EBE7] p-3"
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

      {step !== "idle" && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
          data-testid="referral-payout-sheet"
        >
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-white p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#13251D]">
                {step === "success"
                  ? t("referral.payoutSuccessTitle", { defaultValue: "Payout confirmed" })
                  : t("referral.requestPayout", { defaultValue: "Request payout" })}
              </h2>
              <button type="button" onClick={closeSheet} className="p-2 rounded-lg hover:bg-[#F5F7F6]" aria-label="Close">
                <X className="h-5 w-5 text-[#65736C]" />
              </button>
            </div>

            {step === "pick" && (
              <div className="space-y-3" data-testid="referral-method-cards">
                <p className="text-sm text-[#65736C]">
                  {t("referral.chooseMethod", { defaultValue: "Choose how you want to receive your commission." })}
                </p>
                {methods.includes("stripe") && (
                  <button
                    type="button"
                    onClick={() => selectMethod("stripe")}
                    data-testid="referral-method-stripe"
                    className="w-full text-left rounded-xl border border-[#E4EBE7] hover:border-[#146744] p-4 space-y-1 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Landmark className="h-5 w-5 text-[#146744]" />
                      <span className="font-bold text-[#13251D]">
                        {t("referral.stripeConnect", { defaultValue: "STRIPE CONNECT" })}
                      </span>
                    </div>
                    <p className="text-sm text-[#65736C]">
                      {t("referral.stripeConnectDesc", {
                        defaultValue: "Receive your earnings through an eligible bank account or debit card.",
                      })}
                    </p>
                    {!data.stripeConnectReady && (
                      <p className="text-xs text-amber-700">
                        {t("referral.stripeOnboardHint", {
                          defaultValue: "Stripe will verify your identity and payout eligibility.",
                        })}
                      </p>
                    )}
                  </button>
                )}
                {methods.includes("fm_card") && (
                  <button
                    type="button"
                    onClick={() => selectMethod("fm_card")}
                    data-testid="referral-method-fm-card"
                    className="w-full text-left rounded-xl border border-[#E4EBE7] hover:border-[#146744] p-4 space-y-1 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-5 w-5 text-[#146744]" />
                      <span className="font-bold text-[#13251D]">
                        {t("referral.fmCard", { defaultValue: "FM CARD" })}
                      </span>
                    </div>
                    <p className="text-sm text-[#65736C]">
                      {t("referral.fmCardDesc", {
                        defaultValue: "Receive your earnings on your FM Card and withdraw through MonCash.",
                      })}
                    </p>
                  </button>
                )}
              </div>
            )}

            {step === "amount" && method && (
              <div className="space-y-3" data-testid="referral-amount-step">
                <p className="text-sm text-[#65736C]">
                  {t("referral.available", { defaultValue: "Available" })}:{" "}
                  <strong className="text-[#146744]">{money(data.available, data.currency)}</strong>
                </p>
                <label className="block text-sm font-semibold text-[#13251D]">
                  {t("referral.payoutAmount", { defaultValue: "Payout amount" })}
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="mt-1.5 w-full h-11 rounded-xl border border-[#E4EBE7] px-3 text-base font-bold text-[#13251D]"
                    data-testid="referral-amount-input"
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStep("pick")}
                    className="flex-1 min-h-11 rounded-[10px] border border-[#E4EBE7] text-sm font-bold"
                  >
                    {t("common.back", { defaultValue: "Back" })}
                  </button>
                  <button
                    type="button"
                    onClick={goConfirm}
                    className="flex-1 min-h-11 rounded-[10px] bg-[#146744] text-white text-sm font-bold"
                    data-testid="referral-amount-continue"
                  >
                    {t("common.continue", { defaultValue: "Continue" })}
                  </button>
                </div>
              </div>
            )}

            {step === "confirm" && method && (
              <div className="space-y-3" data-testid="referral-confirm-step">
                <p className="text-sm text-[#65736C]">
                  {t("referral.confirmPayout", {
                    defaultValue: "Confirm payout of {{amount}} via {{method}}",
                    amount: money(amountMinor / 100, data.currency),
                    method:
                      method === "stripe"
                        ? t("referral.stripeConnect", { defaultValue: "Stripe Connect" })
                        : t("referral.fmCard", { defaultValue: "FM Card" }),
                  })}
                </p>
                {method === "stripe" && !data.stripeConnectReady && (
                  <a
                    href={data.connectOnboardUrl || "/settings/payments"}
                    className="block text-sm font-semibold text-[#146744] underline"
                  >
                    {t("referral.openConnect", { defaultValue: "Open Stripe Connect onboarding" })}
                  </a>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStep("amount")}
                    disabled={payoutLoading}
                    className="flex-1 min-h-11 rounded-[10px] border border-[#E4EBE7] text-sm font-bold"
                  >
                    {t("common.back", { defaultValue: "Back" })}
                  </button>
                  <button
                    type="button"
                    onClick={() => void submitPayout()}
                    disabled={payoutLoading}
                    data-testid="referral-confirm-submit"
                    className="flex-1 min-h-11 rounded-[10px] bg-[#146744] text-white text-sm font-bold disabled:opacity-50 inline-flex items-center justify-center gap-2"
                  >
                    {payoutLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {t("referral.confirm", { defaultValue: "Confirm" })}
                  </button>
                </div>
              </div>
            )}

            {step === "success" && (
              <div className="space-y-3 text-center py-2" data-testid="referral-success-step">
                <CheckCircle2 className="h-12 w-12 text-[#146744] mx-auto" />
                <p className="font-bold text-[#13251D]">
                  {money(successAmount ?? 0, data.currency)}
                </p>
                <p className="text-sm text-[#65736C]">
                  {t("referral.paymentRef", { defaultValue: "Reference" })}:{" "}
                  <span className="font-mono text-[#13251D]">{successRef}</span>
                </p>
                {method === "fm_card" && (
                  <p className="text-sm text-[#65736C]">
                    {t("referral.fmCardNext", {
                      defaultValue: "Open FM Card → Cash Out → MonCash to withdraw on the website.",
                    })}
                  </p>
                )}
                <div className="flex gap-2">
                  {method === "fm_card" && (
                    <a
                      href="/wallet"
                      className="flex-1 min-h-11 rounded-[10px] border border-[#146744] text-[#146744] text-sm font-bold inline-flex items-center justify-center"
                    >
                      {t("referral.openFmCard", { defaultValue: "Open FM Card" })}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={closeSheet}
                    className="flex-1 min-h-11 rounded-[10px] bg-[#146744] text-white text-sm font-bold"
                  >
                    {t("common.done", { defaultValue: "Done" })}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {toast && (
        <p className="fixed bottom-20 left-1/2 -translate-x-1/2 bg-[#13251D] text-white text-xs font-semibold px-3 py-2 rounded-full z-[60]">
          {toast}
        </p>
      )}
    </div>
  );
}
