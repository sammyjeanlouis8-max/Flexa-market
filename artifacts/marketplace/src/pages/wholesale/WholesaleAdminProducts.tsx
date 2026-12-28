import { useTranslation } from "react-i18next";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import AdminModuleModelsPanel from "@/components/admin/AdminModuleModelsPanel";
import { useAuth } from "@/contexts/auth";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { useEffect } from "react";
import { useLocation } from "wouter";

export default function WholesaleAdminProducts() {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  const allowed = canAccessWholesaleAdmin(user);

  useEffect(() => {
    if (isLoading) return;
    if (!allowed) setLocation("/wholesale");
  }, [allowed, isLoading, setLocation]);

  if (isLoading || !allowed) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-sm text-muted-foreground">
        {t("common.loading", { defaultValue: "Loading…" })}
      </div>
    );
  }

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.adminProducts", { defaultValue: "Admin · products" })}
        subtitle={t("wholesale.adminProductsSub", {
          defaultValue: "Reject or delete wholesale catalog models (Admin & Super Admin).",
        })}
      >
        <AdminModuleModelsPanel module="wholesale" itemLabel="products" />
      </WholesaleShell>
    </WholesalePageGate>
  );
}
