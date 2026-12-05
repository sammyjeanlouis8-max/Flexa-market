import { useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Globe, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES } from "@/lib/countries";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/**
 * My Account → Settings → Country & Region
 * Sets marketplace browse country for guests (local prefs) and account country for signed-in users.
 * Does not replace checkout shipping address selection.
 */
export default function SettingsCountryRegion() {
  const { t } = useTranslation();
  const { user, refreshUser, token } = useAuth();
  const { country, setGuestCountry, detecting, refreshDetection } = useShoppingLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const activeCountry = user?.country ?? country;

  const invalidateListings = () => {
    queryClient.invalidateQueries({ queryKey: ["listings-infinite"] });
    queryClient.invalidateQueries({
      predicate: (q) => {
        const key = String(q.queryKey?.[0] ?? "");
        return key.includes("/api/listings") || key.includes("/api/videos");
      },
    });
  };

  const selectCountry = async (next: string) => {
    if (busy || next === activeCountry) return;
    setBusy(next);
    try {
      if (!user) {
        setGuestCountry(next);
      } else {
        await apiFetch("/api/me/country", {
          method: "PATCH",
          body: JSON.stringify({ country: next }),
        });
        await refreshUser?.();
      }
      invalidateListings();
      toast({
        title: t("settings.preferenceSaved", { defaultValue: "Preference saved" }),
        description: `${COUNTRY_FLAGS[next] ?? ""} ${next}`.trim(),
      });
    } catch (e) {
      toast({
        title: t("common.error", { defaultValue: "Something went wrong" }),
        description: e instanceof Error ? e.message : undefined,
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-3 sm:p-4 md:p-5 space-y-4 pb-24">
      <div className="flex items-center gap-2">
        <Link
          href={user ? "/settings" : "/"}
          className="h-11 w-11 rounded-full flex items-center justify-center hover:bg-accent"
          aria-label={t("settings.backToSettings", { defaultValue: "Back to settings" })}
          data-testid="button-back-settings"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-lg font-bold truncate">
            {t("settings.countryRegion", { defaultValue: "Country & Region" })}
          </h1>
          <p className="text-xs text-muted-foreground">
            {t("settings.countryRegionSub", {
              defaultValue: "Controls marketplace product filtering. Shipping addresses stay in checkout.",
            })}
          </p>
        </div>
      </div>

      <Card className="rounded-2xl border-border p-4 space-y-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
            <Globe className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              {t("settings.currentCountry", { defaultValue: "Current marketplace country" })}
            </p>
            <p className="text-sm text-muted-foreground truncate" data-testid="country-region-current">
              {activeCountry
                ? `${COUNTRY_FLAGS[activeCountry] ?? ""} ${activeCountry}`.trim()
                : t("settings.noCountryYet", { defaultValue: "Not set yet" })}
            </p>
          </div>
          {!user && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={detecting}
              onClick={() => void refreshDetection()}
              data-testid="country-region-redetect"
            >
              {detecting ? <Loader2 className="h-4 w-4 animate-spin" /> : t("home.redetect", { defaultValue: "Detect" })}
            </Button>
          )}
        </div>
        <p className="text-[12px] text-muted-foreground leading-relaxed">
          {user
            ? t("settings.countryRegionSignedInHint", {
                defaultValue:
                  "Your account country drives search and browsing. Delivery addresses are managed separately under Settings → Delivery addresses.",
              })
            : t("settings.countryRegionGuestHint", {
                defaultValue:
                  "Guests can set a browse country here. Sign in to sync it with your account. Checkout shipping addresses are unchanged.",
              })}
        </p>
        {!user && !token ? (
          <Link href="/auth/login" className="inline-flex text-sm font-semibold text-[hsl(152,45%,32%)]">
            {t("auth.signIn", { defaultValue: "Sign in" })} →
          </Link>
        ) : null}
      </Card>

      <div>
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 px-1">
          {t("settings.selectCountry", { defaultValue: "Select country" })}
        </h2>
        <div className="space-y-2" data-testid="country-region-list">
          {SUPPORTED_COUNTRIES.map((c) => {
            const selected = c === activeCountry;
            return (
              <button
                key={c}
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void selectCountry(c)}
                className={cn(
                  "w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                  selected
                    ? "border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/30"
                    : "border-border bg-card hover:bg-muted/50",
                )}
                data-testid={`country-region-option-${c}`}
              >
                <span className="text-xl" aria-hidden>
                  {COUNTRY_FLAGS[c] ?? "🌍"}
                </span>
                <span className="flex-1 font-medium text-sm">{c}</span>
                {busy === c ? (
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                ) : selected ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
