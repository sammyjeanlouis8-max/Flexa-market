import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { authPathWithNext } from "@/lib/authIntent";
import { canAccessAutoparts, AUTOPARTS_PUBLIC_LAUNCH } from "@/lib/autopartsAccess";

/**
 * Flexa Autoparts access gate.
 * While AUTOPARTS_PUBLIC_LAUNCH is false, only Super Admin may enter.
 * Merchant / garage / request routes also require authentication when asked.
 */
export function AutopartsPageGate({
  children,
  requireAuth = false,
}: {
  children: ReactNode;
  requireAuth?: boolean;
}) {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const [pathname, setLocation] = useLocation();
  const redirected = useRef(false);
  const needsAuth = requireAuth || !AUTOPARTS_PUBLIC_LAUNCH;
  const allowed = canAccessAutoparts(user as any);

  useEffect(() => {
    if (isLoading || redirected.current) return;
    if (needsAuth && !user) {
      const rawPath = `${window.location.pathname}${window.location.search || ""}`;
      const intended =
        rawPath.startsWith("/autoparts") || rawPath.startsWith("/smart-scan")
          ? rawPath
          : pathname.startsWith("/autoparts") || pathname.startsWith("/smart-scan")
            ? pathname
            : "/autoparts";
      redirected.current = true;
      setLocation(authPathWithNext("/auth/login", intended));
      return;
    }
    if (user && !allowed) {
      redirected.current = true;
      setLocation("/");
    }
  }, [needsAuth, isLoading, user, allowed, pathname, setLocation]);

  if (isLoading || (needsAuth && !user)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-sm text-muted-foreground">
        {t("common.loading", { defaultValue: "Loading…" })}
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-sm text-muted-foreground" data-testid="autoparts-staff-only">
        {t("autoparts.staffPreviewOnly", {
          defaultValue: "Flexa Autoparts is in Super Admin preview only and is not publicly available yet.",
        })}
      </div>
    );
  }

  return <>{children}</>;
}
