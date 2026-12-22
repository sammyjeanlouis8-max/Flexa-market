import { SERVICES_DIGITAL_CATEGORIES } from "@/lib/servicesCategoriesCatalog";
import { digitalSubcategoryOptions } from "@/lib/servicesFormSchemas/digitalSubcategories";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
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
  const { user } = useAuth();
  const rawId = new URLSearchParams(useSearch()).get("id");
  return <GigForm key={`${user?.id}:${rawId ?? "new"}`} editId={rawId == null ? null : Number(rawId)} />;
}

function GigForm({ editId }: { editId: number | null }) {
  const { t, i18n } = useTranslation();
  const { token, user } = useAuth();
  const [loaded, setLoaded] = useState(editId === null);
  const [currency, setCurrency] = useState("USD");
  const [status, setStatus] = useState("draft");
  const editing = editId !== null;
  const [, setLocation] = useLocation();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const subcategories = digitalSubcategoryOptions(category);
  const validCategory = SERVICES_DIGITAL_CATEGORIES.some(c => c.slug === category);
  function selectCategory(value: string) { setCategory(value); setSubcategory(""); }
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
    if (editId !== null) {
      if (!token || !user?.id) return;
      if (!Number.isSafeInteger(editId) || editId < 1) {
        setError("Identifiant invalide");
        return;
      }
      const controller = new AbortController();
      apiFetch<{
        listing: { title: string; description?: string; category?: string; subcategory?: string; status: string; sellerId: number;
          cover_image?: string; coverImage?: string; gallery?: string[] };
        packages: { tier: string; features?: string[]; delivery_days: number; price_cents: number; currency: string }[];
      }>(`/api/services/digital/listings/${editId}`, { signal: controller.signal }).then(({ listing, packages }) => {
        if (controller.signal.aborted) return;
        if (Number(listing.sellerId) !== Number(user.id)) throw new Error("Accès refusé");
        const basic = packages.find(pkg => pkg.tier === "basic");
        setTitle(listing.title);
        setDescription(listing.description || "");
        setCategory(listing.category || "");
        setSubcategory(String(listing.subcategory || ""));
        setStatus(listing.status);
        setPhotos([listing.coverImage || listing.cover_image || "", ...(listing.gallery || [])].filter(Boolean));
        if (basic) {
          setPrice((basic.price_cents / 100).toFixed(2));
          setDeliveryDays(String(basic.delivery_days));
          setCurrency(basic.currency);
          setIncludesText((basic.features || []).join("\n"));
        }
        setLoaded(true);
      }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
      return () => controller.abort();
    }
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as {
        title?: string;
        description?: string;
        category?: string;
          subcategory?: string;
        includesText?: string;
        price?: string;
        deliveryDays?: string;
        photos?: string[];
      };
      if (d.title) setTitle(d.title);
      if (d.description) setDescription(d.description);
      if (d.category) setCategory(d.category);
        if (d.subcategory) setSubcategory(d.subcategory);
      if (d.includesText) setIncludesText(d.includesText);
      if (d.price) setPrice(d.price);
      if (d.deliveryDays) setDeliveryDays(d.deliveryDays);
      if (d.photos?.length) setPhotos(d.photos);
    } catch {
      /* ignore */
    }
    return undefined;
  }, [editId, token, user?.id]);

  useEffect(() => {
    if (editing) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ title, description, category, subcategory, includesText, price, deliveryDays, photos }),
        );
      } catch {
        /* ignore */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [editing, title, description, category, subcategory, includesText, price, deliveryDays, photos]);

  const gated = !token;

  async function createListing(publish: boolean) {
    if (!validCategory && (publish || category)) {
      setError(t("services.digitalCategoryRequired", { defaultValue: "Choose a digital category." })); return;
    }
    if (!photos.length) {
      setError(
        t("services.coverRequired", {
          defaultValue: "Upload at least one cover or portfolio photo.",
        }),
      );
      return;
    }
    const priceCents = Math.round((Number(price) || 0) * 100);
    if (!loaded || saving || publishing) return;
    if (!Number.isInteger(Number(deliveryDays)) || Number(deliveryDays) < 1 || Number(deliveryDays) > 90) {
      setError(t("services.deliveryDays", { defaultValue: "Delivery days" }) + " (1–90)");
      return;
    }
    if (!Number.isSafeInteger(priceCents) || priceCents < 1 || priceCents > 50_000_000) {
      setError(t("services.invalidPrice", { defaultValue: "Fixed-price offers need a price greater than 0." }));
      return;
    }
    if (publish) setPublishing(true);
    else setSaving(true);
    setError(null);
    try {
      const basicPackage = {
        priceCents, deliveryDays: Number(deliveryDays),
        features: includesText.split(editing ? /\n/ : /[\n,]/).map(s => s.trim()).filter(Boolean).slice(0, 20),
      };
      const changes = {
        title: title.trim(), description: description.trim(), category,
        subcategory: subcategories.some(o => o.value === subcategory) ? subcategory : null,
        coverImage: photos[0], gallery: photos.slice(1),
        status: publish ? "published" : "draft",
      };
      let id = editId;
      if (id !== null) {
        await apiFetch(`/api/services/digital/listings/${id}`, {
          method: "PATCH", body: JSON.stringify({ ...changes, basicPackage }),
        });
      } else {
        const data = await apiFetch<{id: number}>("/api/services/digital/listings", {
          method: "POST",
          body: JSON.stringify({
            ...changes, language: (i18n.language || "en").slice(0, 2),
            packages: [{ ...basicPackage, tier: "basic", title: title.trim(), currency: "USD", revisions: 1 }],
          }),
        });
        id = data.id;
        if (!id) throw new Error("Could not create listing");
        localStorage.removeItem(DRAFT_KEY);
      }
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
      setError(err?.message || "Could not save listing");
    } finally {
      setSaving(false);
      setPublishing(false);
    }
  }

  if (editing && !loaded) return (
    <div className="mx-auto max-w-xl px-4 py-6">
      {gated ? <Link href={`/auth/login?next=${encodeURIComponent(`/services/digital/sell?id=${editId}`)}`}>Log in</Link>
        : error ? <p role="alert">{error}</p> : <Loader2 className="animate-spin" />}
    </div>
  );
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-6" data-testid="digital-service-sell">
      <Link href="/services/digital" className="text-sm text-muted-foreground">
        ← Digital Services
      </Link>
      <h1 className="text-2xl font-black tracking-tight">
        {editing ? t("common.edit", { defaultValue: "Modifier" }) : t("services.createGig", { defaultValue: "Create gig" })}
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
        max={editing ? 13 : 6}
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
              // Category selection is explicit; AI cannot invent a category.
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
      <label className="block text-sm font-semibold">
        {t("services.digitalCategoryLabel", { defaultValue: "Digital category" })}
        <select className="mt-1 w-full rounded-lg border bg-background p-3" value={validCategory ? category : ""} onChange={e => selectCategory(e.target.value)}>
          <option value="">{t("services.digitalCategoryRequired", { defaultValue: "Choose a digital category" })}</option>
          {SERVICES_DIGITAL_CATEGORIES.map(cat => <option key={cat.slug} value={cat.slug}>{t(cat.labelKey, { defaultValue: cat.slug })}</option>)}
        </select>
      </label>
      {subcategories.length > 0 && <label className="block text-sm font-semibold">
        {t("services.subcategory", { defaultValue: "Service subtype (optional)" })}
        <select className="mt-1 w-full rounded-lg border bg-background p-3" value={subcategories.some(o => o.value === subcategory) ? subcategory : ""} onChange={e => setSubcategory(e.target.value)}>
          <option value="">—</option>
          {subcategories.map(opt => <option key={opt.value} value={opt.value}>{t(opt.labelKey, { defaultValue: opt.value.replace(/_/g, " ") })}</option>)}
        </select>
      </label>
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
      <p className="text-sm font-bold">Basic · {currency} · {t("services.deliveryDays", { defaultValue: "Delivery days" })}</p>
      <div className="grid grid-cols-2 gap-2">
        <Input
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          type="number"
          min="0.01"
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
            disabled={saving || publishing || title.trim().length < 3}
            variant="outline"
            onClick={() => void createListing(false)}
          >
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t("services.saveDigitalDraft", { defaultValue: "Save draft" })}
          </Button>
          <Button
            disabled={saving || publishing || title.trim().length < 3}
            onClick={() => void createListing(true)}
            data-testid="digital-publish-gig"
          >
            {publishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {editing && status === "published" ? t("common.save", { defaultValue: "Enregistrer" }) : t("services.publishGig", { defaultValue: "Publish gig" })}
          </Button>
        </div>
      )}
    </div>
  );
}
