import { useAuth } from "@/contexts/auth";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "react-i18next";
import { createElement, useCallback } from "react";
import { formatRestrictionReason } from "@/lib/restrictionNotice";
import { useLocation } from "wouter";
import { ToastAction, type ToastActionElement } from "@/components/ui/toast";

export function useRestriction() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t } = useTranslation();
  const [, setLocation] = useLocation();

  const expiryMs = user?.restrictedUntil ? Date.parse(user.restrictedUntil) : NaN;
  const isExpired = Number.isFinite(expiryMs) && expiryMs <= Date.now();

  const isRestricted = !!user?.isRestricted && !isExpired;

  const restrictedUntil = Number.isFinite(expiryMs) ? new Date(expiryMs) : null;

  const reason = isRestricted ? formatRestrictionReason(user?.restrictionReason, t) : null;
  const showRestrictionToast = useCallback(() => {
    toast({
      title: t("restriction.title"),
      description: [reason, t("restriction.desc"), restrictedUntil && t("restriction.expiresOn", { date: restrictedUntil.toLocaleDateString() })].filter(Boolean).join(" "),
      variant: "destructive",
      action: createElement(ToastAction, {
        altText: t("restriction.contactSupport"),
        onClick: () => setLocation("/support"),
      }, t("restriction.contactSupport")) as unknown as ToastActionElement,
    });
  }, [toast, t, setLocation, reason, expiryMs]);

  return { isRestricted, restrictedUntil, reason, showRestrictionToast };
}
