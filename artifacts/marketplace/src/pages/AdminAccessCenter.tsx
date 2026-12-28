import { useEffect, useState } from "react";
import { Link } from "wouter";
import { CheckCircle2, Lock, ShieldCheck, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";

type AccessProfile = {
  id: number; role: string; scopeLevel: string; scopeCountry?: string | null;
  scopeCountries?: string[] | null; scopeDepartment?: string | null; scopeCity?: string | null;
  permissions: Record<string, boolean>;
};
const capabilities = ["users", "bans", "restrictions", "listings", "reports", "support", "orders", "deliveries", "deliveryFinancialActions", "payments", "finance", "refunds", "boosts", "globalSearch", "activityLogs", "globalAudit", "adminTeam", "resetPasswords"] as const;

export default function AdminAccessCenter() {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [state, setState] = useState<{ token: string; profile: AccessProfile; mfa: boolean | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const profile = state?.token === token && state?.profile.id === user?.id ? state.profile : null;
  const label = (key: string, fallback: string) => t("adminAccess." + key, { defaultValue: fallback });

  useEffect(() => {
    let active = true;
    setState(null);
    setFailed(false);
    if (!token || !user?.id) return;
    void (async () => {
      try {
        const result = await apiFetch<AccessProfile>("/api/admin/me");
        if (result.id !== user.id) throw new Error("Session changed");
        let mfa: boolean | null = null;
        if (result.permissions.mfa) {
          try { mfa = (await apiFetch<{ enabled: boolean }>("/api/admin/mfa/status")).enabled; } catch { /* unknown */ }
        }
        if (active) setState({ token, profile: result, mfa });
      } catch { if (active) setFailed(true); }
    })();
    return () => { active = false; };
  }, [token, user?.id, revision]);

  return <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6" data-testid="admin-access-center">
    <header className="flex items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-xl font-bold"><ShieldCheck className="h-6 w-6" />{label("title", "Access center")}</h1>
      <Button variant="outline" size="sm" onClick={() => setRevision(v => v + 1)}><RefreshCw className="mr-2 h-4 w-4" />{label("refresh", "Refresh")}</Button>
    </header>
    {!profile ? <p role="status" className="rounded-xl border bg-card p-4 text-sm">{failed ? label("error", "Unable to verify access. Try again.") : label("loading", "Verifying access…")}</p> : <>
      <section className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
        <div><p className="text-xs text-muted-foreground">{label("role", "Role")}</p><p className="font-semibold capitalize">{profile.role === "superadmin" ? "Super Admin" : profile.role}</p></div>
        <div><p className="text-xs text-muted-foreground">{label("scope", "Assigned geographic scope")}</p><p className="font-semibold">{profile.scopeLevel}</p><p className="text-sm">{[profile.scopeCountries?.join(", ") || profile.scopeCountry, profile.scopeDepartment, profile.scopeCity].filter(Boolean).join(" · ")}</p></div>
        <div className="sm:col-span-2 border-t pt-3">
          <p className="text-xs text-muted-foreground">MFA</p>
          <p className="font-semibold">{!profile.permissions.mfa ? label("unavailable", "Not available for this role") : state?.mfa === true ? label("enabled", "Enabled") : state?.mfa === false ? label("unenrolled", "Not enrolled") : label("unknown", "Status unavailable")}</p>
          {profile.permissions.mfa && <Link href="/admin/mfa" className="mt-1 inline-block text-sm font-semibold text-emerald-800 dark:text-emerald-300">{label("manageMfa", "Manage MFA")}</Link>}
        </div>
      </section>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{label("permissions", "Effective permissions")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{label("scopeNote", "Actions remain subject to geographic scope and server checks.")}</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">{capabilities.map(key => { const permission = key === "reports" ? "moderationReports" : key === "support" ? "supportTickets" : key; return <li key={key} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
          <span>{key === "support" ? t("adminNav.support", { defaultValue: "Support" }) : label(key, key)}</span>
          <span className={profile.permissions[permission] ? "flex items-center gap-1 text-emerald-700 dark:text-emerald-300" : "flex items-center gap-1 text-muted-foreground"}>
            {profile.permissions[permission] ? <CheckCircle2 className="h-4 w-4" /> : <Lock className="h-4 w-4" />}{profile.permissions[permission] ? label("allowed", "Allowed") : label("restricted", "Restricted")}
          </span>
        </li>; })}</ul>
        <p className="mt-3 text-xs text-muted-foreground">{label("auditNote", "Only Super Admin can view all staff activity and use cross-module search for orders, deliveries and reports. Other roles retain their permitted module pages.")}</p>
      </section>
      {profile.permissions.adminTeam && <Link href="/admin/team" className="inline-flex min-h-10 items-center rounded-lg px-4 py-2 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{ backgroundColor: "hsl(152, 65%, 18%)" }}>{label("manageTeam", "Manage admin team")}</Link>}
    </>}
  </main>;
}
