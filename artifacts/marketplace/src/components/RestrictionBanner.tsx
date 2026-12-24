import { ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRestriction } from "@/hooks/useRestriction";
import { Link } from "wouter";

interface Props {
  action?: "comment" | "message" | "post" | "boost";
}

export function RestrictionBanner({ action }: Props) {
  const { t, i18n } = useTranslation();
  const { restrictedUntil, reason } = useRestriction();

  const actionLabel = action ? t(`restriction.actions.${action}`) : null;

  const expiry = restrictedUntil
    ? restrictedUntil.toLocaleDateString(i18n.resolvedLanguage || i18n.language, {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;

  return (
    <div role="status" className="flex items-start gap-2.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
      <ShieldAlert className="h-4 w-4 mt-0.5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold leading-snug">
          {t("restriction.title")}
        </p>
        <p className="text-xs leading-relaxed">
          {actionLabel
            ? t("restriction.cannotAction", { action: actionLabel })
            : ""}
        </p>
        <p className="break-words text-xs font-medium leading-relaxed" data-testid="account-restriction-reason">{reason ?? t("restriction.reasonMissing")}</p>
        {expiry && <p className="text-xs leading-relaxed">{t("restriction.expiresOn", { date: expiry })}</p>}
        <Link href="/support" className="mt-2 inline-flex rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold underline underline-offset-2" data-testid="account-restriction-support">{t("restriction.contactSupport")}</Link>
      </div>
    </div>
  );
}
