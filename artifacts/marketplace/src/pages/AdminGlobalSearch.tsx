import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft, Search } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Hit = {
  bucket: string;
  id: number;
  title: string;
  subtitle?: string;
  href: string;
  score: number;
};

export default function AdminGlobalSearch() {
  const { token } = useAuth();
  const [, setLocation] = useLocation();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setHits([]);
    setError(null);
    setLoading(false);
    if (!token || q.trim().length < 2) {
      return;
    }
    const controller = new AbortController();
    const handle = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<{ results: Hit[] }>(
          `/api/admin/global-search?q=${encodeURIComponent(q.trim())}`, { signal: controller.signal },
        );
        if (!controller.signal.aborted) setHits(res.results || []);
      } catch (e: any) {
        if (!controller.signal.aborted) { setError(e?.message || "Search failed"); setHits([]); }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 280);
    return () => { window.clearTimeout(handle); controller.abort(); };
  }, [q, token]);

  return (
    <>
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        <div>
          <Link href="/admin" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Command Center
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Search className="h-5 w-5 text-[var(--flexa-green)]" /> Global Search
          </h1>
          <p className="text-sm text-muted-foreground">Search permitted records. Some categories require Super Admin access.</p>
        </div>

        <Input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name, email, phone, or ID…"
          data-testid="admin-global-search-input"
        />

        {loading ? <p className="text-sm text-muted-foreground">Searching…</p> : null}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}

        <ul className="space-y-2">
          {hits.map((h) => (
            <li key={`${h.bucket}-${h.id}`}>
              <Button
                variant="outline"
                className="h-auto w-full justify-start gap-3 px-3 py-3 text-left"
                onClick={() => setLocation(h.href)}
              >
                <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                  {h.bucket}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{h.title}</span>
                  {h.subtitle ? <span className="block truncate text-xs text-muted-foreground">{h.subtitle}</span> : null}
                </span>
              </Button>
            </li>
          ))}
        </ul>

        {!loading && q.trim().length >= 2 && hits.length === 0 && !error ? (
          <p className="text-sm text-muted-foreground">No matches.</p>
        ) : null}
      </div>
    </>
  );
}
