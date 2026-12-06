import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { isSuperAdminUser } from "@/lib/adminCountryAccess";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";

type Flags = {
  freezeBoosts: boolean;
  freezePayouts: boolean;
  freezeNewListings: boolean;
  freezeLogins: boolean;
  maintenanceMessage: string;
  updatedAt: string | null;
};

const TOGGLES: Array<{ key: string; flag: keyof Flags; label: string; desc: string }> = [
  { key: "emergency_freeze_boosts", flag: "freezeBoosts", label: "Freeze boost approvals", desc: "Hard-blocks admin boost approve (HTTP 423)." },
  { key: "emergency_freeze_payouts", flag: "freezePayouts", label: "Freeze payouts", desc: "Hard-blocks cashout, seller mark-paid, and escrow release." },
  { key: "emergency_freeze_new_listings", flag: "freezeNewListings", label: "Freeze new listings", desc: "Hard-blocks POST /listings publish." },
  { key: "emergency_freeze_logins", flag: "freezeLogins", label: "Freeze customer logins", desc: "Hard-blocks email/phone login for non-staff accounts." },
];

export default function AdminEmergency() {
  const { user, token } = useAuth();
  const isSuper = isSuperAdminUser(user as any);
  const { toast } = useToast();
  const [flags, setFlags] = useState<Flags | null>(null);
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !isSuper) return;
    setError(null);
    try {
      const res = await apiFetch<{ flags: Flags }>("/api/admin/emergency");
      setFlags(res.flags);
      setMessage(res.flags.maintenanceMessage || "");
    } catch (e: any) {
      setError(e?.message || "Failed to load emergency controls");
    }
  }, [token, isSuper]);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = async (key: string, value: boolean | string) => {
    if (confirm.trim().toUpperCase() !== "EMERGENCY") {
      toast({ title: "Confirmation required", description: "Type EMERGENCY in the confirm box first.", variant: "destructive" });
      return;
    }
    setBusy(key);
    try {
      const res = await apiFetch<{ flags: Flags }>("/api/admin/emergency", {
        method: "PUT",
        body: JSON.stringify({ key, value, confirm: "EMERGENCY" }),
      });
      setFlags(res.flags);
      toast({ title: "Emergency control updated" });
    } catch (e: any) {
      toast({ title: "Update failed", description: e?.message || "Request failed", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  if (!isSuper) {
    return (
      <>
        <div className="p-6 text-sm text-muted-foreground">Super Admin only.</div>
      </>
    );
  }

  return (
    <>
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        <div>
          <Link href="/admin" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Command Center
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <ShieldAlert className="h-5 w-5 text-red-600" /> Emergency Center
          </h1>
          <p className="text-sm text-muted-foreground">Kill-switches for incidents. Changes are audited.</p>
        </div>

        {error ? <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
          <label className="text-xs font-bold uppercase text-amber-900">Confirm phrase</label>
          <Input
            className="mt-1 bg-white"
            placeholder='Type EMERGENCY to enable toggles'
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            data-testid="admin-emergency-confirm"
          />
        </div>

        <div className="space-y-3">
          {TOGGLES.map((t) => {
            const on = Boolean(flags?.[t.flag]);
            return (
              <div key={t.key} className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4">
                <div>
                  <p className="font-semibold">{t.label}</p>
                  <p className="text-xs text-muted-foreground">{t.desc}</p>
                  <p className="mt-1 text-xs font-bold uppercase tracking-wide">{on ? "ON" : "OFF"}</p>
                </div>
                <Button
                  variant={on ? "destructive" : "default"}
                  disabled={!!busy}
                  onClick={() => void apply(t.key, !on)}
                  data-testid={`admin-emergency-${t.key}`}
                >
                  {busy === t.key ? "Saving…" : on ? "Turn off" : "Turn on"}
                </Button>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border bg-card p-4 space-y-2">
          <label className="text-sm font-semibold">Maintenance message</label>
          <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} />
          <Button
            variant="outline"
            disabled={!!busy}
            onClick={() => void apply("emergency_maintenance_message", message)}
          >
            Save message
          </Button>
          {flags?.updatedAt ? (
            <p className="text-xs text-muted-foreground">Last update: {new Date(flags.updatedAt).toLocaleString()}</p>
          ) : null}
        </div>
      </div>
    </>
  );
}
