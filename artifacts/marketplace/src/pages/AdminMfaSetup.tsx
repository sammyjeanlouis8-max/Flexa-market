import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, KeyRound } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";

type Status = { enabled: boolean; required: boolean; verified: boolean };

export default function AdminMfaSetup() {
  const { token, user, setToken } = useAuth();
  const { toast } = useToast();
  const [status, setStatus] = useState<Status | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [otpauthUrl, setOtpauthUrl] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [nextToken, setNextToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const s = await apiFetch<Status>("/api/admin/mfa/status");
      setStatus(s);
    } catch (e: any) {
      setError(e?.message || "Failed to load MFA status");
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const enroll = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ secret: string; otpauthUrl: string }>("/api/admin/mfa/enroll", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setSecret(res.secret);
      setOtpauthUrl(res.otpauthUrl);
      toast({ title: "Scan the secret in your authenticator app" });
    } catch (e: any) {
      setError(e?.message || "Enrollment failed");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ recoveryCodes: string[]; token: string }>("/api/admin/mfa/confirm", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      // Keep the codes on screen; the new session starts once they are saved.
      setRecovery(res.recoveryCodes || []);
      setNextToken(res.token);
      setCode("");
      setSecret(null);
      setOtpauthUrl(null);
      await load();
      toast({ title: "MFA enabled" });
    } catch (e: any) {
      setError(e?.message || "Confirmation failed");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string }>("/api/admin/mfa/verify", {
        method: "POST",
        body: JSON.stringify({ code: code.trim() }),
      });
      setCode("");
      setToken(res.token, user);
    } catch (e: any) {
      setError(e?.message || "Verification failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="mx-auto max-w-xl space-y-4 p-4 sm:p-6">
        <div>
          <Link href="/admin" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Command Center
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <KeyRound className="h-5 w-5 text-[var(--flexa-green)]" /> Staff MFA
          </h1>
          <p className="text-sm text-muted-foreground">
            Admins and super admins need an authenticator app to open admin tools. Each check lasts 12 hours.
          </p>
        </div>

        {error ? <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

        <div className="rounded-2xl border bg-card p-4">
          <p className="text-sm font-semibold">Status: {status?.enabled ? "Enabled" : "Not enrolled"}</p>
          {status && !status.enabled && !secret ? (
            <Button className="mt-3" onClick={() => void enroll()} disabled={busy} data-testid="admin-mfa-enroll">
              Start enrollment
            </Button>
          ) : null}
        </div>

        {status?.enabled && !status.verified && !recovery ? (
          <form
            className="space-y-3 rounded-2xl border bg-card p-4"
            onSubmit={(e) => { e.preventDefault(); void verify(); }}
          >
            <p className="text-sm font-semibold">Enter the code from your authenticator app, or a recovery code</p>
            <Input
              placeholder="Code"
              aria-label="Authenticator or recovery code"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              data-testid="admin-mfa-verify-code"
            />
            <Button type="submit" disabled={busy || code.trim().length < 6} data-testid="admin-mfa-verify">
              Verify
            </Button>
          </form>
        ) : null}

        {secret ? (
          <div className="space-y-3 rounded-2xl border bg-card p-4">
            <p className="text-sm font-semibold">Authenticator secret</p>
            <code className="block break-all rounded-lg bg-muted px-3 py-2 text-xs">{secret}</code>
            {otpauthUrl ? (
              <a className="text-xs font-semibold text-[var(--flexa-green)] underline" href={otpauthUrl}>
                Open otpauth link
              </a>
            ) : null}
            <Input
              placeholder="6-digit code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              data-testid="admin-mfa-code"
            />
            <Button onClick={() => void confirm()} disabled={busy || code.trim().length < 6}>
              Confirm & enable
            </Button>
          </div>
        ) : null}

        {recovery?.length ? (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
            <p className="font-bold text-amber-950">Recovery codes (shown once)</p>
            <ul className="mt-2 space-y-1 font-mono text-sm text-amber-950">
              {recovery.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            {nextToken ? (
              <Button className="mt-3" onClick={() => setToken(nextToken, user)} data-testid="admin-mfa-continue">
                I saved these codes
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
