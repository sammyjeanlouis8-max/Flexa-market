import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import AdminMfaSetup from "@/pages/AdminMfaSetup";

type MfaStatus = { enabled: boolean; required: boolean; verified: boolean };
const RECHECK_MS = 5 * 60_000;

/**
 * Admin pages open only after this session passes two-step verification.
 * The API enforces the same rule; this screen lets staff set it up or pass it.
 */
export function AdminMfaGate({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const { user, token } = useAuth();
  const role = user?.role;
  const mandatory =
    !!user && role !== "moderator" && role !== "support" &&
    (user.isAdmin || user.isSuperAdmin || role === "admin" || role === "superadmin");
  const active = mandatory && !!token && /^\/admin(\/|$)/.test(location);
  const [checked, setChecked] = useState<{ token: string; verified: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async () => {
    if (!token) return;
    try {
      const status = await apiFetch<MfaStatus>("/api/admin/mfa/status");
      setChecked({ token, verified: !status.required || status.verified });
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Could not check two-step verification");
    }
  }, [token]);

  useEffect(() => {
    if (!active) return;
    void check();
    const timer = setInterval(() => void check(), RECHECK_MS);
    return () => clearInterval(timer);
  }, [active, check]);

  if (!active) return <>{children}</>;
  const current = checked?.token === token ? checked : null;
  if (current?.verified) return <>{children}</>;
  if (current) return <AdminMfaSetup />;
  return (
    <div className="mx-auto max-w-xl space-y-3 p-6 text-sm text-muted-foreground" role="status">
      <p>{error ?? "Checking two-step verification…"}</p>
      {error ? <Button onClick={() => void check()}>Try again</Button> : null}
    </div>
  );
}
