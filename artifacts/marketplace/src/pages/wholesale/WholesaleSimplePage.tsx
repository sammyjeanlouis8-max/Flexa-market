import type { ReactNode } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleListCard,
  WholesaleShell,
  WholesaleStat,
} from "@/components/wholesale/WholesaleShell";

const forestBtn =
  "inline-flex h-11 items-center justify-center rounded-xl bg-[#005C40] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#004832]";
const forestOutlineBtn =
  "inline-flex h-11 items-center justify-center rounded-xl border border-[#005C40]/30 bg-white px-4 text-sm font-bold text-[#005C40] shadow-sm hover:bg-[#E6F7EF]";

export type SimpleItem = { title: string; meta: string; href?: string; badge?: string };

export function WholesaleSimplePage({
  title,
  titleKey,
  subtitle,
  subtitleKey,
  stats,
  items,
  actions,
  children,
  emptyTitle,
  emptyBody,
  emptyAction,
  requireAuth = false,
  requireAdmin = false,
}: {
  title?: string;
  titleKey?: string;
  subtitle?: string;
  subtitleKey?: string;
  stats?: Array<{ label: string; labelKey?: string; value: string | number }>;
  items?: SimpleItem[];
  actions?: ReactNode;
  children?: ReactNode;
  emptyTitle?: string;
  emptyBody?: string;
  emptyAction?: ReactNode;
  requireAuth?: boolean;
  requireAdmin?: boolean;
}) {
  const { t } = useTranslation();
  const resolvedTitle = titleKey ? t(titleKey, { defaultValue: title || titleKey }) : title || "";
  const resolvedSubtitle = subtitleKey
    ? t(subtitleKey, { defaultValue: subtitle || "" })
    : subtitle;
  const hasItems = (items?.length ?? 0) > 0;
  const showEmpty = !hasItems && !children;

  return (
    <WholesalePageGate requireAuth={requireAuth || requireAdmin} requireAdmin={requireAdmin}>
      <WholesaleShell title={resolvedTitle} subtitle={resolvedSubtitle} actions={actions}>
        {stats && stats.length > 0 && (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((s) => (
              <WholesaleStat
                key={s.labelKey || s.label}
                label={s.labelKey ? t(s.labelKey, { defaultValue: s.label }) : s.label}
                value={s.value}
              />
            ))}
          </div>
        )}
        {children}
        {hasItems ? (
          <div className="space-y-2">
            {items!.map((item) => (
              <WholesaleListCard
                key={`${item.title}-${item.meta}`}
                href={item.href ?? "/wholesale"}
                title={item.title}
                meta={item.meta}
                badge={item.badge}
              />
            ))}
          </div>
        ) : null}
        {showEmpty ? (
          <WholesaleEmpty
            title={
              emptyTitle ||
              t("wholesale.emptyTitle", { defaultValue: "Nothing here yet" })
            }
            body={
              emptyBody ||
              t("wholesale.emptyChatOnlyBody", {
                defaultValue:
                  "Flexa Wholesale is chat-only. Negotiate depot pickup with suppliers — no Buy Now, cart, or fabricated deals.",
              })
            }
            action={
              emptyAction ?? (
                <Link href="/wholesale" className={forestBtn}>
                  {t("wholesale.backCatalog", { defaultValue: "Back to catalog" })}
                </Link>
              )
            }
          />
        ) : null}
      </WholesaleShell>
    </WholesalePageGate>
  );
}

export function WholesaleFormPage({
  title,
  titleKey,
  subtitle,
  subtitleKey,
  fields,
  submitLabel,
  submitLabelKey,
}: {
  title?: string;
  titleKey?: string;
  subtitle?: string;
  subtitleKey?: string;
  fields: Array<{ label: string; labelKey?: string; defaultValue?: string; type?: string }>;
  submitLabel?: string;
  submitLabelKey?: string;
}) {
  const { t } = useTranslation();
  const resolvedTitle = titleKey ? t(titleKey, { defaultValue: title || titleKey }) : title || "";
  const resolvedSubtitle = subtitleKey
    ? t(subtitleKey, { defaultValue: subtitle || "" })
    : subtitle;
  const resolvedSubmit = submitLabelKey
    ? t(submitLabelKey, { defaultValue: submitLabel || "Save" })
    : submitLabel || t("wholesale.save", { defaultValue: "Save" });

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell title={resolvedTitle} subtitle={resolvedSubtitle}>
        <form
          className="space-y-3 rounded-2xl border border-border/70 bg-white p-4 shadow-sm dark:bg-[hsl(152,16%,12%)]"
          onSubmit={(e) => e.preventDefault()}
        >
          {fields.map((f) => (
            <div key={f.labelKey || f.label}>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {f.labelKey ? t(f.labelKey, { defaultValue: f.label }) : f.label}
              </label>
              <input
                type={f.type ?? "text"}
                defaultValue={f.defaultValue}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            {t("wholesale.chatOnlyFooter", {
              defaultValue: "Wholesale chat-only · depot in your country · no buy button.",
            })}
          </p>
          <button type="submit" className={forestBtn}>
            {resolvedSubmit}
          </button>
        </form>
        <Link href="/wholesale/seller/dashboard" className={`mt-4 ${forestOutlineBtn}`}>
          {t("wholesale.backSellerDash", { defaultValue: "Back to seller dashboard" })}
        </Link>
      </WholesaleShell>
    </WholesalePageGate>
  );
}