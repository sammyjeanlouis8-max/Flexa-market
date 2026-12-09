import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2, Sparkles } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const DRAFT_KEY = "flexa_digital_gig_draft_v1";

export default function DigitalServiceSell() {
  const { t, i18n } = useTranslation();
  const { token } = useAuth();
  const [, setLocation] = useLocation();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [includesText, setIncludesText] = useState("");
  const [price, setPrice] = useState("25");
  const [deliveryDays, setDeliveryDays] = useState("3");
  const [photos, setPhotos] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as {
        title?: string;
        description?: string;
        category?: string;
        includesText?: string;
        price?: string;
        deliveryDays?: string;
        photos?: string[];
      };
      if (d.title) setTitle(d.title);
      if (d.description) setDescription(d.description);
      if (d.category) setCategory(d.category);
      if (d.includesText) setIncludesText(d.includesText);
      if (d.price) setPrice(d.price);
      if (d.deliveryDays) setDeliveryDays(d.deliveryDays);
      if (d.photos?.length) setPhotos(d.photos);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ title, description, category, includesText, price, deliveryDays, photos }),
        );
      } catch {
        /* ignore */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [title, description, category, includesText, price, deliveryDays, photos]);

  const gated = !token;

  async function createListing(publish: boolean) {
    if (!photos.length) {
      setError(
        t("services.coverRequired", {
          defaultValue: "Upload at least one cover or portfolio photo.",
        }),
      );
      return;
    }
    const priceCents = Math.round((Number(price) || 0) * 100);
    if (publish && priceCents <= 0) {
      setError(t("services.invalidPrice", { defaultValue: "Fixed-price offers need a price greater than 0." }));
      return;
    }
    if (publish) setPublishing(true);
    else setSaving(true);
    setError(null);
    try {
      const descParts = [description.trim()];
      if (includesText.trim()) descParts.push(`Includes: ${includesText.trim()}`);
      if (deliveryDays.trim()) descParts.push(`Delivery: ${deliveryDays.trim()} day(s)`);
      const data = await apiFetch<{
        id?: number;
        listing?: { id: number; status?: string };
        status?: string;
      }>("/api/services/digital/listings", {
        method: "POST",
        body: JSON.stringify({
          title,
          description: descParts.filter(Boolean).join("\n\n"),
          category,
          language: (i18n.language || "en").slice(0, 2),
          coverImage: photos[0],
          gallery: photos.slice(1),
        }),
      });
      const id = data.listing?.id ?? data.id;
      if (!id) throw new Error("Could not create listing");

      await apiFetch(`/api/services/digital/listings/${id}/packages`, {
        method: "PUT",
        body: JSON.stringify({
          packages: [
            {
              tier: "basic",
              title: title.trim() || "Basic",
              description: includesText.trim() || description.trim() || "Digital deliverable",
              priceCents: Math.max(100, priceCents || 2500),
              currency: "USD",
              deliveryDays: Math.max(1, Math.min(90, Math.floor(Number(deliveryDays) || 3))),
              revisions: 1,
              features: includesText
                .split(/[\n,]/)
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 8),
            },
          ],
        }),
      });

      if (publish) {
        await apiFetch(`/api/services/digital/listings/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: "published" }),
        });
      }

      localStorage.removeItem(DRAFT_KEY);
      setNotice(
        publish
          ? t("services.digitalPublished", {
              defaultValue: "Gig published. Digital offers are visible worldwide (no GPS required).",
            })
          : t("services.digitalDraftSaved", {
              defaultValue: "Saved as draft. Checkout remains disabled.",
              status: "draft",
            }),
      );
      setLocation(`/services/digital/${id}`);
    } catch (err: any) {
      setError(err?.message || "Could not create listing");
    } finally {
      setSaving(false);
      setPublishing(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-6" data-testid="digital-service-sell">
      <Link href="/services/digital" className="text-sm text-muted-foreground">
        ← Digital Services
      </Link>
      <h1 className="text-2xl font-black tracking-tight">
        {t("services.createGig", { defaultValue: "Create gig" })}
      </h1>
      <p className="rounded-xl border border-[hsl(152,35%,88%)] bg-[hsl(152,40%,97%)] px-3 py-2 text-sm text-[hsl(152,30%,28%)]">
        {t("services.digitalWorldwideHint", {
          defaultValue: "Digital offers are available worldwide — no address or GPS required.",
        })}
      </p>
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        {t("services.checkoutDeferredNote", {
          defaultValue:
            "In-app checkout is deferred for store policy. Orders can still start so you can deliver files.",
        })}
      </p>

      <WasabiPhotoField
        value={photos}
        onChange={setPhotos}
        max={6}
        required
        label={t("services.coverImage", { defaultValue: "Cover & portfolio photos" })}
      />

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={aiLoading || !title.trim()}
          onClick={async () => {
            setAiLoading(true);
            setError(null);
            try {
              const data = await apiFetch<{
                suggestion?: any;
                title?: string;
                description?: string;
                category?: string;
              }>("/api/services/digital/ai/listing-assist", {
                method: "POST",
                body: JSON.stringify({
                  language: (i18n.language || "en").slice(0, 2),
                  notes: `Title: ${title}\nCategory: ${category}\nNotes: ${description}`,
                }),
              });
              const s = data.suggestion || data;
              if (s.title && !title.trim()) setTitle(String(s.title));
              else if (s.title) setTitle((prev) => prev || String(s.title));
              if (s.description && !description.trim()) setDescription(String(s.description));
              if (s.category && !category.trim()) setCategory(String(s.category));
              setNotice(
                t("services.aiEditableNote", {
                  defaultValue: "AI suggestions filled empty fields only. Review before saving.",
                }),
              );
            } catch (err: any) {
              setError(err?.message || "AI assist unavailable — continue manually.");
            } finally {
              setAiLoading(false);
            }
          }}
        >
          {aiLoading ? (
            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="mr-1 h-3.5 w-3.5" />
          )}
          AI assist
        </Button>
      </div>

      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t("services.gigTitle", { defaultValue: "Offer title (e.g. Logo design)" })}
      />
      <Input
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        placeholder={t("services.categoryOptional", { defaultValue: "Category (optional)" })}
      />
      <Textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        rows={4}
        placeholder={t("services.descriptionOptional", { defaultValue: "Description (optional)" })}
      />
      <Textarea
        value={includesText}
        onChange={(e) => setIncludesText(e.target.value)}
        rows={2}
        placeholder={t("services.offerIncludes", {
          defaultValue: "What the client receives (files, revisions…)",
        })}
      />
      <div className="grid grid-cols-2 gap-2">
        <Input
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          type="number"
          min="1"
          step="0.01"
          placeholder={t("services.price", { defaultValue: "Fixed price (USD)" })}
        />
        <Input
          value={deliveryDays}
          onChange={(e) => setDeliveryDays(e.target.value)}
          type="number"
          min="1"
          placeholder={t("services.deliveryDays", { defaultValue: "Delivery days" })}
        />
      </div>

      {notice && <p className="text-xs font-medium text-emerald-700">{notice}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {gated ? (
        <div className="rounded-xl border border-border bg-muted/40 px-3 py-3 text-sm">
          <p className="text-muted-foreground">
            {t("services.signInToSaveGig", {
              defaultValue: "Sign in to save this digital service draft.",
            })}
          </p>
          <Link href="/auth/login" className="mt-2 inline-block text-sm font-semibold text-primary">
            Log in
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={saving || publishing || !title.trim()}
            variant="outline"
            onClick={() => void createListing(false)}
          >
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t("services.saveDigitalDraft", { defaultValue: "Save draft" })}
          </Button>
          <Button
            disabled={saving || publishing || !title.trim()}
            onClick={() => void createListing(true)}
            data-testid="digital-publish-gig"
          >
            {publishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t("services.publishGig", { defaultValue: "Publish gig" })}
          </Button>
        </div>
      )}
    </div>
  );
}
