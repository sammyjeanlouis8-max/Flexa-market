import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2, Sparkles } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export default function DigitalServiceSell() {
  const { t, i18n } = useTranslation();
  const { token } = useAuth();
  const [, setLocation] = useLocation();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!token) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">Sign in to create a digital service.</p>
        <Link href="/auth/login" className="mt-3 inline-block text-sm font-semibold text-primary">Log in</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-6" data-testid="digital-service-sell">
      <Link href="/services/digital" className="text-sm text-muted-foreground">← Digital Services</Link>
      <h1 className="text-2xl font-black tracking-tight">
        {t("services.createGig", { defaultValue: "Create gig" })}
      </h1>
      <p className="text-sm text-muted-foreground">
        Checkout stays disabled. You can publish a draft listing for discovery.
      </p>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={aiLoading || !title.trim()}
          onClick={async () => {
            setAiLoading(true);
            try {
              const data = await apiFetch<{ suggestion?: any; title?: string; description?: string; category?: string }>(
                "/api/services/digital/ai/listing-assist",
                {
                  method: "POST",
                  body: JSON.stringify({
                    language: (i18n.language || "en").slice(0, 2),
                    notes: `Title: ${title}\nCategory: ${category}\nNotes: ${description}`,
                  }),
                },
              );
              const s = data.suggestion || data;
              if (s.title && !title.trim()) setTitle(String(s.title));
              if (s.description) setDescription(String(s.description));
              if (s.category && !category.trim()) setCategory(String(s.category));
            } catch (err: any) {
              setError(err?.message || "AI assist unavailable");
            } finally {
              setAiLoading(false);
            }
          }}
        >
          {aiLoading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1 h-3.5 w-3.5" />}
          AI assist
        </Button>
      </div>

      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Service title" />
      <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category (optional)" />
      <Textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        rows={5}
        placeholder="Description (optional)"
      />

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Button
        disabled={saving || !title.trim()}
        onClick={async () => {
          setSaving(true);
          setError(null);
          try {
            const data = await apiFetch<{ id?: number; listing?: { id: number } }>("/api/services/digital/listings", {
              method: "POST",
              body: JSON.stringify({
                title,
                description,
                category,
                language: (i18n.language || "en").slice(0, 2),
                status: "published",
              }),
            });
            const id = data.listing?.id ?? data.id;
            if (id) setLocation(`/services/digital/${id}`);
          } catch (err: any) {
            setError(err?.message || "Could not create listing");
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Publish listing
      </Button>
    </div>
  );
}
