import { useState, type FormEvent } from "react";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { StripeConnectPanel } from "@/components/payments/SellerPayoutPanels";
import { useAuth } from "@/contexts/auth";
import { wholesaleSellerSettings } from "@/lib/wholesaleApi";

function SettingsForm({ userId }: { userId: number }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [logo, setLogo] = useState<string[]>();
  const [cover, setCover] = useState<string[]>();
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const settings = useQuery({
    queryKey: ["wholesale-settings", userId], queryFn: () => wholesaleSellerSettings(), gcTime: 0,
  });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!values || saving) return;
    const data = new FormData(event.currentTarget);
    setSaving(true);
    setNotice("");
    try {
      const logoUrl = logo ? logo[0] ?? null : values.logoUrl;
      const coverUrl = cover ? cover[0] ?? null : values.coverUrl;
      if ([logoUrl, coverUrl].some(url => url && !url.startsWith("https://"))) throw new Error("HTTPS required");
      const saved = await wholesaleSellerSettings({
        logoUrl,
        coverUrl,
        company: String(data.get("company")).trim(),
        // chatAuto is persisted but not implemented — always store false so the UI is not misleading.
        chatAuto: false,
        showStock: data.has("showStock"),
      });
      client.setQueryData(["wholesale-settings", userId], saved);
      void client.invalidateQueries({ queryKey: ["wholesale-store", userId] });
      setNotice("wholesale.changesSaved");
    } catch {
      setNotice("wholesale.saveFailed");
    } finally {
      setSaving(false);
    }
  }
  const values = settings.data;
  return (
    <WholesaleShell title={t("wholesale.sellerSettingsTitle")}>
      {values ? (
        <form onSubmit={save} onChange={() => setNotice("")}>
          <fieldset disabled={saving} className="space-y-4 rounded-2xl border p-4">
            <WasabiPhotoField max={1} label={t("wholesale.storeCover")}
              value={cover ?? (values.coverUrl ? [values.coverUrl] : [])}
              onChange={urls => { setCover(urls); setNotice(""); }} />
            <WasabiPhotoField max={1} label={t("wholesale.storeLogo")}
              value={logo ?? (values.logoUrl ? [values.logoUrl] : [])}
              onChange={urls => { setLogo(urls); setNotice(""); }} />
            <label className="block">{t("wholesale.companyLabel")}
              <input name="company" maxLength={160} defaultValue={values.company} className="mt-1 h-11 w-full rounded-xl border px-3" />
            </label>
            <p className="rounded-xl border border-dashed border-border/80 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              {t("wholesale.chatAutoUnavailable", {
                defaultValue:
                  "Auto-reply is not available yet. New buyer chats stay in your Flexa inbox for manual reply.",
              })}
            </p>
            <label className="flex justify-between">{t("wholesale.showStockLabel")}
              <input type="checkbox" name="showStock" defaultChecked={values.showStock} />
            </label>
            <p className="text-xs text-muted-foreground">
              {t("wholesale.showStockHint", {
                defaultValue: "When off, stock quantity is hidden from buyer API responses — not only on screen.",
              })}
            </p>
            <button className="inline-flex h-11 w-fit items-center justify-center rounded-lg bg-[#105D33] px-4 text-sm font-bold text-white hover:bg-[#0d4c29]">{t("wholesale.saveChanges")}</button>
          </fieldset>
        </form>
      ) : <p>{t(settings.isLoading ? "common.loading" : "wholesale.failedLoad")}</p>}
      {notice && <p role="status">{t(notice)}</p>}
      <div className="mt-6 space-y-2 rounded-2xl border p-4">
        <h2 className="text-sm font-bold">{t("wholesale.connectPayouts", { defaultValue: "Connect payouts" })}</h2>
        <p className="text-xs text-muted-foreground">
          {t("wholesale.deliveryRuleHint")}
        </p>
        <StripeConnectPanel />
      </div>
    </WholesaleShell>
  );
}

export default function WholesaleSellerSettings() {
  const { user } = useAuth();
  return <WholesalePageGate requireAuth>{user && <SettingsForm key={user.id} userId={user.id} />}</WholesalePageGate>;
}
