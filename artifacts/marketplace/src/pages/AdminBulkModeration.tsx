import { useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, Layers } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

export default function AdminBulkModeration() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [idsRaw, setIdsRaw] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const parseIds = () =>
    [...new Set(
      idsRaw
        .split(/[\s,;]+/)
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0),
    )].slice(0, 100);

  const run = async (action: "approve" | "reject" | "suspend") => {
    if (!token) return;
    const ids = parseIds();
    if (!ids.length) {
      toast({ title: "Add listing IDs", variant: "destructive" });
      return;
    }
    if ((action === "reject" || action === "suspend") && reason.trim().length < 3) {
      toast({ title: "Reason required", variant: "destructive" });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await apiFetch<{ ok: number; total: number }>(`/api/admin/moderation/bulk`, {
        method: "POST",
        body: JSON.stringify({ action, ids, reason: reason.trim() }),
      });
      setResult(`${action}: ${res.ok}/${res.total} succeeded`);
      toast({ title: "Bulk moderation applied" });
    } catch (e: any) {
      toast({ title: "Bulk failed", description: e?.message || "Try again", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 sm:p-6" data-testid="admin-bulk-moderation">
      <div>
        <Link href="/admin/moderation" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> Moderation
        </Link>
        <h1 className="flex items-center gap-2 text-xl font-bold">
          <Layers className="h-5 w-5 text-[var(--flexa-green)]" /> Bulk moderation
        </h1>
        <p className="text-sm text-muted-foreground">Approve, reject, or suspend up to 100 listing IDs.</p>
      </div>

      <Textarea
        value={idsRaw}
        onChange={(e) => setIdsRaw(e.target.value)}
        placeholder="Listing IDs — comma or newline separated"
        className="min-h-[120px]"
      />
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (required for reject/suspend)"
      />
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void run("approve")}>Approve</Button>
        <Button disabled={busy} variant="destructive" onClick={() => void run("reject")}>Reject</Button>
        <Button disabled={busy} variant="outline" onClick={() => void run("suspend")}>Suspend</Button>
      </div>
      {result ? <p className="text-sm font-medium text-emerald-700">{result}</p> : null}
    </div>
  );
}
