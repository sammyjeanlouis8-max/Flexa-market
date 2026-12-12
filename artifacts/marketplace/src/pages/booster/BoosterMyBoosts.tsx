import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { BarChart3, Loader2, Pause, Play, Plus, Settings, Wallet } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useToast } from "@/hooks/use-toast";
import { apiGet } from "@/lib/api";
import BoosterLayout from "./BoosterLayout";

interface Campaign {
  boostId: number;
  listingId: number;
  title: string;
  thumbnail: string | null;
  adFormat: string;
  status: string;
  impressions: number;
  clicks: number;
  reach: number;
  videoViews: number;
  budget: number;
  startsAt: string | null;
  endsAt: string | null;
}

type Tab = "all" | "active" | "finished";

function formatMoney(n: number) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(n);
  } catch {
    return `$${n.toFixed(2)}`;
  }
}

function formatCount(n: number) {
  try {
    return new Intl.NumberFormat(undefined).format(Math.max(0, Math.round(n)));
  } catch {
    return String(Math.max(0, Math.round(n)));
  }
}

export default function BoosterMyBoosts() {
  const { t } = useTranslation();
  const { token } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("all");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<number | null>(null);
  const [walletUsd, setWalletUsd] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!token) { setLoading(false); return; }
    setLoading(true);
    try {
      const [campRes, wallet] = await Promise.all([
        fetch("/api/booster/campaigns", {
          headers: { Authorization: `Bearer ${token}` },
        }).then((r) => r.json()),
        apiGet("/wallet/balance").catch(() => null) as Promise<{
          availableUsd?: number;
          balanceUsd?: number;
        } | null>,
      ]);
      setCampaigns(campRes.campaigns || []);
      if (wallet) {
        setWalletUsd(wallet.availableUsd ?? wallet.balanceUsd ?? 0);
      }
    } catch {
      setCampaigns([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const matchesTab = (status: string, k: Tab) => {
    if (k === "all") return true;
    if (k === "finished") return status === "expired" || status === "completed";
    // Actives: running + paused (still manageable)
    return status === "active" || status === "paused";
  };

  const filtered = campaigns.filter((c) => matchesTab(c.status, tab));

  const performances = useMemo(() => {
    const impressions = campaigns.reduce((s, c) => s + (c.impressions || 0), 0);
    const clicks = campaigns.reduce((s, c) => s + (c.clicks || 0), 0);
    const reach = campaigns.reduce((s, c) => s + (c.reach || Math.round((c.impressions || 0) * 0.62)), 0);
    const messages = campaigns.reduce((s, c) => s + (c.videoViews || 0), 0);
    return { impressions, reach, clicks, messages };
  }, [campaigns]);

  const availableBudget = useMemo(() => {
    if (walletUsd != null) return walletUsd;
    return campaigns
      .filter((c) => c.status === "active" || c.status === "paused")
      .reduce((s, c) => s + Math.max(0, c.budget), 0);
  }, [campaigns, walletUsd]);

  const pauseOrResume = async (c: Campaign, action: "pause" | "resume") => {
    if (!token) return;
    setActingId(c.boostId);
    try {
      const res = await fetch(`/api/booster/campaigns/${c.boostId}/${action}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: data.error || t("booster.myBoosts.actionFailed", { defaultValue: "Could not update campaign" }),
          variant: "destructive",
        });
        return;
      }
      toast({
        title: action === "pause"
          ? t("booster.myBoosts.paused", { defaultValue: "Campaign paused" })
          : t("booster.myBoosts.resumed", { defaultValue: "Campaign resumed" }),
      });
      await load();
    } catch {
      toast({
        title: t("booster.myBoosts.actionFailed", { defaultValue: "Could not update campaign" }),
        variant: "destructive",
      });
    } finally {
      setActingId(null);
    }
  };

  const tabs: Array<{ key: Tab; label: string }> = [
    { key: "all", label: t("booster.tabs.all", { defaultValue: "Toutes" }) },
    { key: "active", label: t("booster.tabs.active", { defaultValue: "Actives" }) },
    { key: "finished", label: t("booster.tabs.finished", { defaultValue: "Finies" }) },
  ];

  return (
    <BoosterLayout
      title={t("booster.myBoosts.flexaBoost", { defaultValue: "Flexa Boost" })}
      subtitle={t("booster.myBoosts.subtitle", { defaultValue: "Budget, performances et campagnes." })}
    >
      <div className="bp-card" style={{ marginBottom: "1rem" }} data-testid="flexa-boost-budget">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="text-xs font-semibold text-slate-500">
              {t("booster.myBoosts.availableBudget", { defaultValue: "Budget disponible" })}
            </div>
            <div className="text-3xl font-black mt-1">{formatMoney(availableBudget)}</div>
          </div>
          <div className="flex gap-2">
            <Link href="/wallet" className="bp-btn bp-btn-ghost" style={{ display: "inline-flex", gap: 6 }} data-testid="flexa-boost-recharge">
              <Wallet className="h-4 w-4" />
              {t("booster.myBoosts.recharge", { defaultValue: "Recharger" })}
            </Link>
            <Link href="/settings" className="bp-btn bp-btn-ghost" style={{ display: "inline-flex", gap: 6 }} aria-label="Settings">
              <Settings className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      <div className="bp-tabs" role="tablist">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`bp-tab${tab === item.key ? " on" : ""}`}
            onClick={() => setTab(item.key)}
            data-testid={`booster-tab-${item.key}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="bp-card" style={{ marginBottom: "1rem" }} data-testid="flexa-boost-performances">
        <div className="font-bold text-sm mb-3">
          {t("booster.myBoosts.performances", { defaultValue: "Performances" })}
        </div>
        <div className="grid grid-cols-2 gap-px bg-slate-200 rounded-xl overflow-hidden border border-slate-200">
          {([
            ["impressions", t("booster.analytics.impressions", { defaultValue: "Impressions" }), performances.impressions],
            ["reach", t("booster.analytics.reach", { defaultValue: "Portée" }), performances.reach],
            ["clicks", t("booster.analytics.clicks", { defaultValue: "Clics" }), performances.clicks],
            ["messages", t("booster.analytics.messages", { defaultValue: "Messages" }), performances.messages],
          ] as const).map(([key, label, value]) => (
            <div key={key} className="bg-white p-3">
              <div className="text-xs text-slate-500 font-semibold">{label}</div>
              <div className="text-xl font-black mt-1">{formatCount(value)}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="font-bold text-sm">
          {t("booster.myBoosts.myCampaigns", { defaultValue: "Mes campagnes" })}
        </div>
        <Link href="/booster/create" className="bp-btn bp-btn-primary" style={{ display: "inline-flex", gap: 6 }} data-testid="flexa-boost-create">
          <Plus className="h-4 w-4" />
          {t("booster.myBoosts.create", { defaultValue: "Créer" })}
        </Link>
      </div>

      <div className="bp-card">
        {loading ? (
          <div className="bp-empty"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div>
        ) : filtered.length === 0 ? (
          <div className="bp-empty">
            <p>{t("booster.myBoosts.empty")}</p>
            <Link href="/booster/create" className="bp-btn bp-btn-primary" style={{ display: "inline-flex", marginTop: "1rem", gap: 8 }}>
              <Plus className="h-4 w-4" /> {t("booster.nav.create")}
            </Link>
          </div>
        ) : (
          filtered.map((c) => {
            const spent = c.status === "draft" ? 0 : Math.min(c.budget, Math.round(((c.impressions || 0) / 200) * 100) / 100);
            const remaining = Math.max(0, c.budget - spent);
            const progress = c.budget > 0 ? Math.min(100, (spent / c.budget) * 100) : 0;
            const activeLike = c.status === "active" || c.status === "paused";
            return (
              <div key={c.boostId} className="bp-campaign" data-testid={`booster-campaign-${c.boostId}`} style={{ alignItems: "start" }}>
                {c.thumbnail ? (
                  <img src={c.thumbnail} alt="" className="bp-thumb" />
                ) : (
                  <div className="bp-thumb" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm truncate">{c.title}</div>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className={`bp-badge ${c.status}`}>
                      {t(`booster.status.${c.status}`, { defaultValue: c.status })}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-2 space-y-1">
                    <div className="flex justify-between gap-3">
                      <span>{t("booster.myBoosts.budget", { defaultValue: "Budget" })}</span>
                      <strong>{formatMoney(c.budget)}</strong>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>{t("booster.myBoosts.spent", { defaultValue: "Dépensé" })}</span>
                      <strong>{formatMoney(spent)}</strong>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>{t("booster.myBoosts.remaining", { defaultValue: "Restant" })}</span>
                      <strong>{formatMoney(remaining)}</strong>
                    </div>
                  </div>
                  <div className="bp-meter" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
                  <div className="text-[11px] text-slate-500 text-right mt-0.5">{Math.round(progress)}%</div>
                  <div className="bp-campaign-actions">
                    {c.status === "active" && (
                      <button
                        type="button"
                        className="bp-btn bp-btn-ghost"
                        disabled={actingId === c.boostId}
                        onClick={() => void pauseOrResume(c, "pause")}
                        data-testid={`booster-pause-${c.boostId}`}
                      >
                        {actingId === c.boostId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pause className="h-3.5 w-3.5" />}
                        {t("booster.myBoosts.pause", { defaultValue: "Pause" })}
                      </button>
                    )}
                    {c.status === "paused" && (
                      <button
                        type="button"
                        className="bp-btn bp-btn-ghost"
                        disabled={actingId === c.boostId}
                        onClick={() => void pauseOrResume(c, "resume")}
                        data-testid={`booster-resume-${c.boostId}`}
                      >
                        {actingId === c.boostId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                        {t("booster.myBoosts.resume", { defaultValue: "Resume" })}
                      </button>
                    )}
                    <Link
                      href={`/boost-analytics/${c.boostId}`}
                      className="bp-btn bp-btn-ghost"
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      {t("booster.myBoosts.statistics", { defaultValue: "Statistiques" })}
                    </Link>
                    <Link
                      href={`/booster/create?listingId=${c.listingId}`}
                      className="bp-btn bp-btn-ghost"
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      {t("booster.myBoosts.manage", { defaultValue: "Gérer" })}
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </BoosterLayout>
  );
}
