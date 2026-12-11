import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useSEO } from "@/hooks/useSEO";
import {
  categorySlugFromPath,
  getInitialSearchUrlState,
  SEARCH_DEFAULT_MAX_PRICE,
  useSearchUrlSync,
} from "@/hooks/useSearchUrlSync";
import { Search as SearchIcon, SlidersHorizontal, X, Globe, ChevronRight, ShieldCheck, Camera, ImageIcon, Sparkles, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MobileSelect } from "@/components/ui/mobile-select";
import { Slider } from "@/components/ui/slider";
import { useGetListings, useGetCategories, type Category, type Listing } from "@workspace/api-client-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import ListingCard from "@/components/ListingCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useTranslation } from "react-i18next";
import { apiFetch } from "@/lib/api";
import { prefersDesktopFilePicker } from "@/lib/desktopMedia";

import { COUNTRY_FLAGS } from "@/lib/countries";
import { parseAdminScopeCountriesList } from "@/lib/adminCountryAccess";
import { useAdminCountry } from "@/contexts/admin-country";

// ── Debounce hook — delays updating the value until the user stops typing ─────
function useDebounce<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

// ── Filter panel (extracted so it can be called as a function, not a component,
//    avoiding remount-on-every-render caused by inline component definitions) ──
interface FilterPanelProps {
  city: string;
  setCity: (v: string) => void;
  category: string;
  setCategory: (v: string) => void;
  subcategory: string;
  setSubcategory: (v: string) => void;
  condition: string;
  setCondition: (v: string) => void;
  priceRange: [number, number];
  setPriceRange: (v: [number, number]) => void;
  adminCountry: string | null;
  setAdminCountry: (v: string | null) => void;
  onClear: () => void;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  scopeLock: string | null;
  userCountry: string | null | undefined;
  selectedParent: any;
  categories: any[] | undefined;
  setPage: (p: number) => void;
  isMultiCountryAdmin: boolean;
  isGlobalAdmin: boolean;
  adminScopeCountriesList: string[];
  pickerCountries: string[];
  canSelectAll: boolean;
}

function FilterPanel({
  city, setCity, category, setCategory,
  subcategory, setSubcategory, condition, setCondition,
  priceRange, setPriceRange,
  adminCountry, setAdminCountry,
  onClear,
  isAdmin, isSuperAdmin, scopeLock, userCountry,
  selectedParent, categories, setPage,
  isMultiCountryAdmin, isGlobalAdmin, adminScopeCountriesList,
  pickerCountries, canSelectAll,
}: FilterPanelProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-5">
      {isAdmin && canSelectAll ? (
        <div>
          <Label className="text-sm font-semibold mb-2 block">
            {isSuperAdmin || isGlobalAdmin ? t("search.countryAdmin") : t("search.country")}
          </Label>
          <MobileSelect
            value={adminCountry ?? "all"}
            onValueChange={v => { setAdminCountry(v === "all" ? null : v); setPage(1); }}
            placeholder={`🌍 ${t("search.allCountries")}`}
            options={[
              { value: "all", label: `🌍 ${t("search.allCountries")}` },
              ...pickerCountries.map(c => ({ value: c, label: `${COUNTRY_FLAGS[c] ?? ""} ${c}` })),
            ]}
            className="text-sm"
            data-testid={isMultiCountryAdmin ? "select-search-country-scoped" : "select-admin-country-search"}
          />
          <p className="text-xs text-muted-foreground mt-1">
            {adminCountry
              ? t("search.filteredTo", { country: adminCountry })
              : t("search.showingAll")}
          </p>
        </div>
      ) : isAdmin && !canSelectAll ? (
        <div>
          <Label className="text-sm font-semibold mb-2 block">{t("search.country")}</Label>
          <div className="flex items-center gap-2 p-2 bg-violet-50 dark:bg-violet-950/30 rounded-lg border border-violet-200 dark:border-violet-800">
            <ShieldCheck className="h-4 w-4 text-violet-500" />
            <span className="text-sm font-medium text-foreground">
              {scopeLock ? `${COUNTRY_FLAGS[scopeLock] ?? ""} ${scopeLock}` : "—"}
            </span>
            <span className="text-xs bg-violet-200 dark:bg-violet-800 text-violet-700 dark:text-violet-300 px-2 py-0.5 rounded-full font-medium ml-auto">
              {t("home.locked", "Locked")}
            </span>
          </div>
        </div>
      ) : userCountry ? (
        <div>
          <Label className="text-sm font-semibold mb-2 block">{t("search.country")}</Label>
          <div className="flex items-center gap-2 p-2 bg-primary/10 rounded-lg border border-primary/20">
            <Globe className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium text-primary">
              {COUNTRY_FLAGS[userCountry]} {userCountry}
            </span>
            <Badge variant="secondary" className="text-xs ml-auto">{t("search.active")}</Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1">{t("search.showingYourCountry")}</p>
        </div>
      ) : null}

      <div>
        <Label className="text-sm font-semibold mb-2 block">{t("search.city")}</Label>
        <Input
          value={city}
          onChange={(e) => { setCity(e.target.value); setPage(1); }}
          placeholder={t("search.cityPlaceholder")}
          className="text-sm"
          data-testid="input-city"
        />
      </div>

      <div>
        <Label className="text-sm font-semibold mb-2 block">{t("search.category")}</Label>
        <MobileSelect
          value={category || "_all"}
          onValueChange={v => { setCategory(v === "_all" ? "" : v); setSubcategory(""); setPage(1); }}
          placeholder={t("search.allCategories")}
          options={[
            { value: "_all", label: t("search.allCategories") },
            ...(categories ?? []).map(c => ({ value: c.slug, label: `${c.icon} ${c.name}` })),
          ]}
          data-testid="select-category"
        />
      </div>

      {selectedParent && (selectedParent as any).children?.length > 0 && (
        <div>
          <Label className="text-sm font-semibold mb-2 block">
            <span className="flex items-center gap-1">
              <ChevronRight className="h-3 w-3" /> {t("search.subcategory")}
            </span>
          </Label>
          <MobileSelect
            value={subcategory || "_all"}
            onValueChange={v => { setSubcategory(v === "_all" ? "" : v); setPage(1); }}
            placeholder={t("search.allSubcategories")}
            options={[
              { value: "_all", label: t("search.allSubcategories") },
              ...((selectedParent as any).children as any[]).map((sub: any) => ({
                value: sub.slug,
                label: `${sub.icon} ${sub.name}`,
              })),
            ]}
            data-testid="select-subcategory"
          />
        </div>
      )}

      <div>
        <Label className="text-sm font-semibold mb-2 block">{t("search.condition")}</Label>
        <MobileSelect
          value={condition || "_all"}
          onValueChange={v => { setCondition(v === "_all" ? "" : v); setPage(1); }}
          placeholder={t("search.anyCondition")}
          options={[
            { value: "_all", label: t("search.anyCondition") },
            { value: "new", label: t("search.conditionNew") },
            { value: "like_new", label: t("search.conditionLikeNew") },
            { value: "good", label: t("search.conditionGood") },
            { value: "fair", label: t("search.conditionFair") },
            { value: "poor", label: t("search.conditionPoor") },
          ]}
          data-testid="select-condition"
        />
      </div>

      <div>
        <Label className="text-sm font-semibold mb-2 block">
          {t("search.priceLabel", {
            min: priceRange[0],
            max: priceRange[1] >= 5000 ? t("search.priceAny") : `$${priceRange[1]}`,
          })}
        </Label>
        <Slider
          min={0} max={5000} step={10}
          value={priceRange}
          onValueChange={(v) => { setPriceRange(v as [number, number]); setPage(1); }}
          className="mt-2"
          data-testid="slider-price"
        />
      </div>

      <Button
        variant="outline"
        size="sm"
        onClick={onClear}
        className="w-full"
        data-testid="button-clear-filters"
      >
        <X className="h-4 w-4 mr-1" /> {t("search.clearFilters")}
      </Button>
    </div>
  );
}

// ── Visual Search State ────────────────────────────────────────────────────────
type VisualSearchStatus = "idle" | "analyzing" | "done" | "error";

// ── SearchPage ─────────────────────────────────────────────────────────────────
export default function SearchPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const initialUrl = getInitialSearchUrlState();
  const pathCategory = categorySlugFromPath();

  const [q, setQ] = useState(initialUrl.q);
  const [category, setCategory] = useState(initialUrl.category);
  const [subcategory, setSubcategory] = useState(initialUrl.subcategory);
  const [condition, setCondition] = useState(initialUrl.condition);
  const [city, setCity] = useState(initialUrl.city);
  const [priceRange, setPriceRange] = useState<[number, number]>([
    initialUrl.minPrice,
    initialUrl.maxPrice,
  ]);
  const [page, setPage] = useState(initialUrl.page);
  const [boostedOnly, setBoostedOnly] = useState(initialUrl.boosted);
  const {
    selectedCountry: adminCountry,
    setSelectedCountry: setAdminCountry,
    effectiveCountry: effectiveAdminCountry,
    pickerCountries,
    canSelectAll: canAdminSelectAllCountriesFromCtx,
    isAdminViewer: isAdminFromCtx,
    isSuperAdmin: isSuperAdminFromCtx,
    isGlobalAdmin: isGlobalAdminSearch,
    isMultiCountryAdmin: isMultiCountryAdminSearch,
  } = useAdminCountry();

  useSearchUrlSync(
    {
      q,
      category,
      subcategory,
      condition,
      city,
      minPrice: priceRange[0],
      maxPrice: priceRange[1],
      page,
      boosted: boostedOnly,
    },
    (next) => {
      setQ(next.q);
      setCategory(next.category);
      setSubcategory(next.subcategory);
      setCondition(next.condition);
      setCity(next.city);
      setPriceRange([next.minPrice, next.maxPrice]);
      setPage(next.page);
      setBoostedOnly(next.boosted);
    },
  );

  // ── Visual search state ──────────────────────────────────────────────────────
  const [vsOpen, setVsOpen] = useState(false);
  const [vsStatus, setVsStatus] = useState<VisualSearchStatus>("idle");
  const [vsPreview, setVsPreview] = useState<string | null>(null);
  const [vsResult, setVsResult] = useState<{ keywords: string; description: string; confidence: string } | null>(null);
  const [vsError, setVsError] = useState<string | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const runVisualSearch = useCallback(async (file: File) => {
    setVsStatus("analyzing");
    setVsResult(null);
    setVsError(null);

    // Show preview
    const reader = new FileReader();
    reader.onload = e => setVsPreview(e.target?.result as string);
    reader.readAsDataURL(file);

    try {
      const token = localStorage.getItem("flexamarket_token");
      const form = new FormData();
      form.append("image", file);
      const res = await fetch("/api/listings/visual-search", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");

      if (data.confidence === "low" || !data.keywords) {
        setVsStatus("done");
        setVsResult({ keywords: "", description: data.description ?? "", confidence: "low" });
      } else {
        setVsStatus("done");
        setVsResult(data);
      }
    } catch (err: any) {
      setVsStatus("error");
      setVsError(err.message ?? t("search.visualSearchError"));
    }
  }, [t]);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setVsOpen(true);
    runVisualSearch(file);
  }, [runVisualSearch]);

  const applyVisualKeywords = useCallback(() => {
    if (vsResult?.keywords) {
      setQ(vsResult.keywords);
      setPage(1);
    }
    setVsOpen(false);
  }, [vsResult]);

  const resetVisualSearch = useCallback(() => {
    setVsStatus("idle");
    setVsPreview(null);
    setVsResult(null);
    setVsError(null);
  }, []);

  // Debounce free-text inputs so the API is called only after the user pauses
  const debouncedQ = useDebounce(q, 300);
  const debouncedCity = useDebounce(city, 300);

  // Global cross-module hits (Auto Parts, Wholesale, Services, etc.) — preserves canonical routes
  const [globalGroups, setGlobalGroups] = useState<Record<string, Array<{
    id: number | string;
    module: string;
    title: string;
    price?: number | null;
    currency?: string | null;
    canonicalRoute: string;
    image?: string | null;
  }>>>({});

  // ── Silently persist search history so the home page can personalise results ──
  useEffect(() => {
    if (!user?.id || debouncedQ.trim().length < 2) return;
    // Fire-and-forget — never blocks or alerts on failure
    apiFetch("/api/listings/search-history", {
      method: "POST",
      body: JSON.stringify({ query: debouncedQ.trim(), category: category || undefined }),
    }).catch(() => {});
  }, [debouncedQ, user?.id]); // category intentionally omitted — one history row per term

  const { data: categories } = useGetCategories();

  const { country: shoppingCountry } = useShoppingLocation();
  const userCountry = user?.country ?? shoppingCountry;
  const isAdmin = isAdminFromCtx;
  const isSuperAdmin = isSuperAdminFromCtx;
  const adminScopeCountriesListSearch = parseAdminScopeCountriesList(user);
  const scopeLock: string | null = (isSuperAdmin || isGlobalAdminSearch || isMultiCountryAdminSearch)
    ? null
    : (adminScopeCountriesListSearch[0] ?? (user as any)?.adminScopeCountry ?? user?.country ?? null);
  const summaryCountry: string | null | undefined = isAdmin ? effectiveAdminCountry : userCountry;

  useEffect(() => {
    if (debouncedQ.trim().length < 2) {
      setGlobalGroups({});
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams({ q: debouncedQ.trim(), limit: "12" });
    if (summaryCountry) params.set("country", summaryCountry);
    fetch(`/api/search/global?${params}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setGlobalGroups(data?.groups && typeof data.groups === "object" ? data.groups : {});
        if (data?.restoreToken) {
          try {
            sessionStorage.setItem(
              "flexa_search_restore",
              JSON.stringify({ token: data.restoreToken, q: debouncedQ, scrollY: window.scrollY }),
            );
          } catch { /* ignore */ }
        }
      })
      .catch(() => {
        if (!cancelled) setGlobalGroups({});
      });
    return () => { cancelled = true; };
  }, [debouncedQ, summaryCountry]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("flexa_search_restore");
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.scrollY != null && typeof parsed.scrollY === "number") {
        requestAnimationFrame(() => window.scrollTo(0, parsed.scrollY));
      }
    } catch { /* ignore */ }
  }, []);

  const selectedParent = useMemo(
    () => categories?.find((c: Category) => c.slug === category),
    [categories, category],
  );

  const categorySeoName = selectedParent?.name || category;
  const isElectronics = pathCategory === "electronics" || category === "electronics";
  const pageHeading = pathCategory
    ? isElectronics
      ? t("seo.electronicsHeading", { defaultValue: "Electronics & phones" })
      : categorySeoName
    : t("seo.searchHeading", { defaultValue: "Search listings" });

  const { data, isLoading } = useGetListings(
    {
      q: debouncedQ || undefined,
      category: category || undefined,
      subcategory: subcategory || undefined,
      condition: condition || undefined,
      minPrice: priceRange[0] || undefined,
      maxPrice: priceRange[1] < SEARCH_DEFAULT_MAX_PRICE ? priceRange[1] : undefined,
      city: debouncedCity || undefined,
      ...(boostedOnly ? { boosted: true } : {}),
      ...(isAdmin && effectiveAdminCountry != null
        ? { country: effectiveAdminCountry }
        : userCountry
          ? { country: userCountry }
          : {}),
      page,
      limit: 20,
    },
    {
      query: {
        queryKey: [
          "listings", debouncedQ, category, subcategory, condition,
          priceRange, debouncedCity, page, user?.id,
          isAdmin ? effectiveAdminCountry : userCountry ?? null,
          boostedOnly,
        ],
      },
    },
  );

  // Faceted /search is always noindex. Canonical category indexing is decided
  // by bot SEO HTML + sitemap (empty categories → noindex / omitted).
  useSEO({
    title: pathCategory
      ? isElectronics
        ? t("seo.electronicsTitle")
        : t("seo.categoryTitle", { name: categorySeoName })
      : t("seo.searchTitle"),
    description: pathCategory
      ? isElectronics
        ? t("seo.electronicsDescription")
        : t("seo.categoryDescription", { name: categorySeoName })
      : t("seo.searchDescription"),
    path: pathCategory ? `/categories/${pathCategory}` : "/search",
    absoluteTitle: true,
    noindex: !pathCategory,
  });

  const clearFilters = useCallback(() => {
    setQ(""); setCategory(""); setSubcategory(""); setCondition("");
    setCity(""); setPriceRange([0, SEARCH_DEFAULT_MAX_PRICE]); setPage(1);
    setBoostedOnly(false);
    if (isSuperAdmin || isGlobalAdminSearch) setAdminCountry(null);
  }, [isSuperAdmin, isGlobalAdminSearch]);

  const filterPanelProps: FilterPanelProps = {
    city, setCity, category, setCategory,
    subcategory, setSubcategory, condition, setCondition,
    priceRange, setPriceRange,
    adminCountry, setAdminCountry,
    onClear: clearFilters,
    isAdmin, isSuperAdmin, scopeLock, userCountry,
    selectedParent, categories,
    setPage,
    isMultiCountryAdmin: isMultiCountryAdminSearch,
    isGlobalAdmin: isGlobalAdminSearch,
    adminScopeCountriesList: adminScopeCountriesListSearch,
    pickerCountries,
    canSelectAll: canAdminSelectAllCountriesFromCtx,
  };

  const activeFiltersCount =
    [category, subcategory, condition, city, q].filter(Boolean).length +
    (boostedOnly ? 1 : 0) +
    (priceRange[0] > 0 || priceRange[1] < SEARCH_DEFAULT_MAX_PRICE ? 1 : 0);

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6">

      {/* ── Hidden file inputs — desktop: gallery/file picker only (no capture) ── */}
      {!prefersDesktopFilePicker() && (
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
        aria-label="Take photo"
      />
      )}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        onChange={handleFileChange}
        aria-label="Choose from gallery"
      />

      {/* ── Visual Search Sheet ── */}
      <Sheet open={vsOpen} onOpenChange={open => { setVsOpen(open); if (!open) resetVisualSearch(); }}>
        <SheetContent side="bottom" className="rounded-t-3xl pb-10 px-0">
          <SheetHeader className="px-5 pb-4 border-b border-border">
            <SheetTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-5 w-5 text-primary" />
              {t("search.visualSearchTitle")}
            </SheetTitle>
          </SheetHeader>

          <div className="px-5 pt-5 space-y-4">
            {/* Image preview */}
            {vsPreview && (
              <div className="relative w-full max-h-56 overflow-hidden rounded-2xl bg-muted flex items-center justify-center">
                <img
                  src={vsPreview}
                  alt="Preview"
                  className="object-contain max-h-56 w-full"
                />
                {vsStatus === "analyzing" && (
                  <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-3 rounded-2xl">
                    <Loader2 className="h-8 w-8 text-white animate-spin" />
                    <p className="text-white text-sm font-medium">{t("search.visualSearchAnalyzing")}</p>
                  </div>
                )}
              </div>
            )}

            {/* Idle — show camera / gallery buttons */}
            {vsStatus === "idle" && !vsPreview && (
              <>
                <p className="text-sm text-muted-foreground text-center">
                  {prefersDesktopFilePicker()
                    ? t("upload.desktopFilePickerHint", {
                        defaultValue: "Opens your computer’s file picker — Finder on Mac, File Explorer on Windows.",
                      })
                    : t("search.visualSearchDesc")}
                </p>
                <div className={`grid gap-3 ${prefersDesktopFilePicker() ? "grid-cols-1" : "grid-cols-2"}`}>
                  {!prefersDesktopFilePicker() && (
                  <button
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex flex-col items-center gap-2 py-5 rounded-2xl border-2 border-dashed border-primary/40 hover:border-primary hover:bg-primary/5 transition-all active:scale-95"
                    data-testid="btn-visual-camera"
                  >
                    <Camera className="h-8 w-8 text-primary" />
                    <span className="text-sm font-semibold text-foreground">{t("search.visualSearchCamera")}</span>
                  </button>
                  )}
                  <button
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex flex-col items-center gap-2 py-5 rounded-2xl border-2 border-dashed border-primary/40 hover:border-primary hover:bg-primary/5 transition-all active:scale-95"
                    data-testid="btn-visual-gallery"
                  >
                    <ImageIcon className="h-8 w-8 text-primary" />
                    <span className="text-sm font-semibold text-foreground">
                      {prefersDesktopFilePicker()
                        ? t("upload.chooseFiles", { defaultValue: "Choose files" })
                        : t("search.visualSearchGallery")}
                    </span>
                  </button>
                </div>
                <p className="text-xs text-muted-foreground text-center">
                  {prefersDesktopFilePicker()
                    ? t("upload.desktopFilePickerHint", {
                        defaultValue: "Opens your computer’s file picker — Finder on Mac, File Explorer on Windows.",
                      })
                    : t("search.visualSearchTip")}
                </p>
              </>
            )}

            {/* Done — show result */}
            {vsStatus === "done" && vsResult && (
              <div className="space-y-3">
                {vsResult.confidence === "low" ? (
                  <div className="flex items-start gap-3 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl">
                    <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-amber-800 dark:text-amber-300">{t("search.visualSearchLowConfidence")}</p>
                      {vsResult.description && <p className="text-xs text-muted-foreground mt-1">{vsResult.description}</p>}
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 rounded-xl">
                    <p className="text-sm font-semibold text-green-800 dark:text-green-300 flex items-center gap-2">
                      <Sparkles className="h-4 w-4" />
                      {t("search.visualSearchFound", { keywords: vsResult.keywords })}
                    </p>
                    {vsResult.description && <p className="text-xs text-muted-foreground mt-1">{vsResult.description}</p>}
                  </div>
                )}

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => { resetVisualSearch(); galleryInputRef.current?.click(); }}
                  >
                    <ImageIcon className="h-4 w-4 mr-1.5" />
                    {t("search.visualSearchGallery")}
                  </Button>
                  {vsResult.keywords && (
                    <Button
                      className="flex-[1.5] bg-primary hover:bg-primary/90"
                      onClick={applyVisualKeywords}
                      data-testid="btn-visual-apply"
                    >
                      <SearchIcon className="h-4 w-4 mr-1.5" />
                      {t("search.visualSearchFound", { keywords: vsResult.keywords })}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Error state */}
            {vsStatus === "error" && (
              <div className="space-y-3">
                <div className="flex items-start gap-3 p-3 bg-destructive/10 border border-destructive/30 rounded-xl">
                  <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <p className="text-sm text-destructive">{vsError ?? t("search.visualSearchError")}</p>
                </div>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => { resetVisualSearch(); galleryInputRef.current?.click(); }}
                >
                  {t("search.visualSearchGallery")}
                </Button>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/90 via-white to-white p-4 sm:p-5 mb-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800/80">
              {summaryCountry
                ? t("search.discoverIn", { country: summaryCountry, defaultValue: `Discover in ${summaryCountry}` })
                : t("search.discover", { defaultValue: "Discover Flexa" })}
            </p>
            <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight mt-0.5">
              {pageHeading}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {isLoading
                ? t("search.searching")
                : summaryCountry
                  ? t("search.listingsFoundIn", { count: data?.total ?? 0, country: summaryCountry })
                  : t("search.listingsFound", { count: data?.total ?? 0 })}
            </p>
          </div>
          {boostedOnly ? (
            <Badge className="self-start bg-orange-100 text-orange-800 hover:bg-orange-100 border-orange-200">
              ⚡ {t("home.boostedListings", { defaultValue: "Boosted listings" })}
            </Badge>
          ) : null}
        </div>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={q}
              onChange={e => { setQ(e.target.value); setPage(1); }}
              placeholder={
                userCountry
                  ? t("search.placeholderCountry", { country: userCountry })
                  : t("search.placeholder")
              }
              className="pl-9 pr-10 h-11 rounded-xl border-emerald-100 bg-white shadow-sm"
              data-testid="input-search"
            />
            <button
              type="button"
              onClick={() => { resetVisualSearch(); setVsOpen(true); }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-muted-foreground hover:text-emerald-700 hover:bg-emerald-50 transition-all active:scale-90"
              title={t("search.visualSearchBtn")}
              data-testid="btn-visual-search"
              aria-label={t("search.visualSearchBtn")}
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>
          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                className="md:hidden relative h-11 rounded-xl border-emerald-200 bg-white font-bold"
                data-testid="button-filters-mobile"
              >
                <SlidersHorizontal className="h-4 w-4 mr-1" /> {t("search.filters")}
                {activeFiltersCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 bg-[#146C43] text-white text-xs font-bold rounded-full h-4 w-4 flex items-center justify-center">
                    {activeFiltersCount}
                  </span>
                )}
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="border-r border-emerald-100">
              <SheetHeader>
                <SheetTitle className="text-emerald-900">{t("search.filters")}</SheetTitle>
              </SheetHeader>
              <div className="mt-6">
                <FilterPanel {...filterPanelProps} />
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      {/* Active filter chips */}
      {(category || subcategory || boostedOnly) && (
        <div className="flex flex-wrap gap-2 mb-4">
          {boostedOnly && (
            <Badge variant="secondary" className="flex items-center gap-1 px-2 py-1 bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300">
              ⚡ {t("home.boostedListings", { defaultValue: "Boosted listings" })}
              <button
                onClick={() => { setBoostedOnly(false); setPage(1); }}
                className="ml-1 hover:text-destructive"
                aria-label="Clear boosted filter"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {category && (
            <Badge variant="secondary" className="flex items-center gap-1 px-2 py-1">
              {categories?.find((c: Category) => c.slug === category)?.icon}{" "}
              {categories?.find((c: Category) => c.slug === category)?.name}
              <button
                onClick={() => { setCategory(""); setSubcategory(""); setPage(1); }}
                className="ml-1 hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {subcategory && (
            <Badge variant="outline" className="flex items-center gap-1 px-2 py-1">
              {(selectedParent as any)?.children?.find((s: any) => s.slug === subcategory)?.icon}{" "}
              {(selectedParent as any)?.children?.find((s: any) => s.slug === subcategory)?.name}
              <button onClick={() => { setSubcategory(""); setPage(1); }} className="ml-1 hover:text-destructive">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
        </div>
      )}

      <div className="flex gap-6">
        {/* Desktop sidebar */}
        <aside className="hidden md:block w-64 flex-shrink-0">
          <div className="bg-card border border-emerald-100 rounded-2xl p-5 sticky top-20 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-black text-foreground">{t("search.filters")}</h3>
              {activeFiltersCount > 0 ? (
                <Badge variant="secondary" className="bg-emerald-50 text-emerald-800 border-emerald-100">
                  {activeFiltersCount}
                </Badge>
              ) : null}
            </div>
            <FilterPanel {...filterPanelProps} />
          </div>
        </aside>

        {/* Results */}
        <div className="flex-1">

          {Object.keys(globalGroups).filter((k) => k !== "market" && (globalGroups[k]?.length ?? 0) > 0).length > 0 && (
            <div className="mb-6 space-y-4" data-testid="global-search-groups">
              {Object.entries(globalGroups)
                .filter(([mod, items]) => mod !== "market" && items.length > 0)
                .map(([mod, items]) => (
                  <section key={mod}>
                    <h2 className="mb-2 text-sm font-bold capitalize text-foreground">
                      {mod === "auto-parts"
                        ? t("search.moduleAutoParts", { defaultValue: "Flexa Auto Parts" })
                        : mod === "wholesale"
                          ? t("search.moduleWholesale", { defaultValue: "Flexa Wholesale" })
                          : mod === "digital-services"
                            ? t("search.moduleDigital", { defaultValue: "Digital Services" })
                            : mod === "beauty"
                              ? t("search.moduleBeauty", { defaultValue: "Séduire Beauty" })
                              : mod}
                    </h2>
                    <ul className="space-y-2">
                      {items.slice(0, 6).map((hit) => (
                        <li key={`${mod}-${hit.id}`}>
                          <a
                            href={hit.canonicalRoute}
                            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-sm hover:border-primary/40"
                            onClick={() => {
                              try {
                                sessionStorage.setItem(
                                  "flexa_search_restore",
                                  JSON.stringify({ q: debouncedQ, scrollY: window.scrollY }),
                                );
                              } catch { /* ignore */ }
                            }}
                          >
                            <span className="truncate font-medium">{hit.title}</span>
                            {hit.price != null && (
                              <span className="shrink-0 tabular-nums text-muted-foreground">
                                {hit.currency || "USD"} {Number(hit.price).toFixed(2)}
                              </span>
                            )}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
            </div>
          )}

          {isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="aspect-square rounded-xl" />
              ))}
            </div>
          ) : data?.listings && data.listings.length > 0 ? (
            <>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
              {data.listings.map((l: Listing) => <ListingCard key={l.id} listing={l} />)}
            </div>
              {data.totalPages > 1 && (
                <div className="flex justify-center gap-2 mt-6">
                  <Button
                    variant="outline"
                    disabled={page === 1}
                    onClick={() => setPage(p => p - 1)}
                    data-testid="button-prev-page"
                  >
                    {t("search.previous")}
                  </Button>
                  <span className="flex items-center px-3 text-sm text-muted-foreground">
                    {t("search.page", { current: page, total: data.totalPages })}
                  </span>
                  <Button
                    variant="outline"
                    disabled={page === data.totalPages}
                    onClick={() => setPage(p => p + 1)}
                    data-testid="button-next-page"
                  >
                    {t("search.next")}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-20 bg-card border border-border rounded-xl">
              <SearchIcon className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
              <p className="font-semibold text-foreground">{t("search.noListingsTitle")}</p>
              <p className="text-sm text-muted-foreground mt-1">{t("search.noListingsDesc")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
