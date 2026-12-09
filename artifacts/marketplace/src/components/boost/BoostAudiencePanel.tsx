import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Check, Globe2, MapPin, Search, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { HAITI_COMMUNES_BY_DEPARTMENT, HAITI_DEPARTMENTS } from "@/lib/haitiCommunes";
import { collapseOverlappingPlaces, placesToStatesCities, type GeoPlace } from "@/lib/geoPlaces";
import { HaitiDepartmentsMap } from "./HaitiDepartmentsMap";
import { LocationAutocomplete } from "./LocationAutocomplete";
import { GeoTargetingMap } from "./GeoTargetingMap";
import { MobileSelect } from "@/components/ui/mobile-select";

export type AudienceTab = "automatic" | "manual" | "map";
export type GeoLevel = "country" | "department" | "city";

const RADIUS_OPTIONS = [1, 5, 10, 25, 50] as const;

export type BoostAudiencePanelHandle = {
  /** Scroll/focus the geographic targeting section (for inline validation). */
  focusGeo: () => void;
  getGeoSectionEl: () => HTMLElement | null;
};

type Props = {
  country: string;
  audienceType: "advantage_plus" | "custom";
  onAudienceType: (v: "advantage_plus" | "custom") => void;
  /** Multi-select departments / states. */
  audStates: string[];
  setAudStates: (v: string[]) => void;
  audCities: string[];
  setAudCities: (v: string[]) => void;
  /** Structured multi-location targets (worldwide autocomplete). */
  audPlaces?: GeoPlace[];
  setAudPlaces?: (v: GeoPlace[]) => void;
  audRadiusKm: number;
  setAudRadiusKm: (v: number) => void;
  ageMin: number;
  ageMax: number;
  setAgeMin: (v: number) => void;
  setAgeMax: (v: number) => void;
  gender: "all" | "male" | "female";
  setGender: (v: "all" | "male" | "female") => void;
  estimatedLabel?: string;
  estimatedSize?: "small" | "medium" | "large";
  /** Inline geo validation error (shown at the map / department section). */
  geoError?: string | null;
  onGeoErrorClear?: () => void;
};

/**
 * Facebook Ads Manager–style desktop audience:
 * left = controls (Advantage+ / Include locations / age / gender),
 * right = map + estimate (sticky on desktop).
 */
export const BoostAudiencePanel = forwardRef<BoostAudiencePanelHandle, Props>(function BoostAudiencePanel({
  country,
  audienceType,
  onAudienceType,
  audStates,
  setAudStates,
  audCities,
  setAudCities,
  audPlaces = [],
  setAudPlaces,
  audRadiusKm,
  setAudRadiusKm,
  ageMin,
  ageMax,
  setAgeMin,
  setAgeMax,
  gender,
  setGender,
  estimatedLabel,
  estimatedSize = "medium",
  geoError = null,
  onGeoErrorClear,
}, ref) {
  const { t } = useTranslation();
  const isCustom = audienceType === "custom";
  const [geoLevel, setGeoLevel] = useState<GeoLevel>("department");
  const [cityQuery, setCityQuery] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const geoSectionRef = useRef<HTMLDivElement>(null);
  const isHaiti = country === "Haiti";
  const flag = COUNTRY_FLAGS[country] ?? "🌍";

  useImperativeHandle(ref, () => ({
    focusGeo: () => {
      geoSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    getGeoSectionEl: () => geoSectionRef.current,
  }));

  const primaryState = audStates[0] ?? "";
  const communes = useMemo(() => {
    if (!isHaiti || audStates.length === 0) return [];
    const set = new Set<string>();
    for (const st of audStates) {
      for (const c of HAITI_COMMUNES_BY_DEPARTMENT[st] ?? []) set.add(c);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [isHaiti, audStates]);

  const filteredCommunes = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    if (!q) return communes;
    return communes.filter((c) => c.toLowerCase().includes(q));
  }, [communes, cityQuery]);

  const setMode = (mode: "advantage_plus" | "custom") => {
    onAudienceType(mode);
    if (mode === "advantage_plus") {
      setAudPlaces?.([]);
      setAudStates([]);
      setAudCities([]);
      onGeoErrorClear?.();
    }
  };

  const toggleCity = (city: string) => {
    onGeoErrorClear?.();
    if (audCities.includes(city)) setAudCities(audCities.filter((c) => c !== city));
    else setAudCities([...audCities, city]);
  };

  const toggleDepartment = (dept: string) => {
    onGeoErrorClear?.();
    onAudienceType("custom");
    if (audStates.includes(dept)) {
      const next = audStates.filter((d) => d !== dept);
      setAudStates(next);
      if (next.length === 0) setAudCities([]);
      else {
        const allowed = new Set(next.flatMap((s) => HAITI_COMMUNES_BY_DEPARTMENT[s] ?? []));
        setAudCities(audCities.filter((c) => allowed.has(c)));
      }
      return;
    }
    setAudStates([...audStates, dept]);
  };

  const selectAllDepartments = () => {
    onGeoErrorClear?.();
    onAudienceType("custom");
    setAudStates([...HAITI_DEPARTMENTS]);
  };

  const clearAllDepartments = () => {
    onGeoErrorClear?.();
    setAudStates([]);
    setAudCities([]);
    setAudPlaces?.([]);
  };

  const syncPlaces = (places: GeoPlace[]) => {
    onGeoErrorClear?.();
    onAudienceType("custom");
    const collapsed = collapseOverlappingPlaces(places);
    setAudPlaces?.(collapsed);
    const { states, cities } = placesToStatesCities(collapsed);
    const mapStates = audStates.filter((s) =>
      HAITI_DEPARTMENTS.includes(s as (typeof HAITI_DEPARTMENTS)[number]),
    );
    setAudStates(Array.from(new Set([...mapStates, ...states])));
    setAudCities(cities);
  };

  const addManualPlace = (place: GeoPlace) => {
    const next = collapseOverlappingPlaces([
      ...audPlaces.filter((p) => p.id !== place.id),
      place,
    ]);
    syncPlaces(next);
  };

  const sizeDots = estimatedSize === "large" ? 3 : estimatedSize === "medium" ? 2 : 1;
  const selectedCount = Math.max(
    audPlaces.length,
    audCities.length,
    audStates.length > 0 && audPlaces.length === 0 ? audStates.length : 0,
  );
  const radiusClamped = Math.min(50, Math.max(1, Math.round(audRadiusKm) || 10));

  const reachCard = (
    <div className="fb-reach-card fb-reach-card-desktop" data-testid="boost-audience-estimate">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {t("boost.audienceSize", { defaultValue: "Audience definition estimate" })}
        </p>
        <p className="text-sm font-bold text-slate-900 mt-0.5 capitalize">
          {estimatedSize === "large"
            ? t("boost.reachLarge", { defaultValue: "Large" })
            : estimatedSize === "small"
              ? t("boost.reachSmall", { defaultValue: "Small" })
              : t("boost.reachMedium", { defaultValue: "Medium" })}
        </p>
        {estimatedLabel ? (
          <p className="text-xs text-slate-500 mt-0.5">{estimatedLabel}</p>
        ) : (
          <p className="text-xs text-slate-400 mt-0.5">
            {t("boost.estimateDisclaimer", {
              defaultValue: "Estimate only — results are not guaranteed.",
            })}
          </p>
        )}
      </div>
      <div className="fb-reach-dots" aria-hidden>
        {[1, 2, 3].map((n) => (
          <span key={n} className={cn("fb-dot", n <= sizeDots && "on")} />
        ))}
      </div>
    </div>
  );

  return (
    <div className="fb-audience fb-audience-desktop" data-testid="boost-audience-panel">
      <div className="fb-audience-head">
        <div>
          <h2 className="fb-audience-title">
            {t("boost.audienceTargetingTitle", { defaultValue: "Audience" })}
          </h2>
          <p className="fb-audience-sub">
            {t("boost.audienceTargetingSubtitle", {
              defaultValue: "Define who sees your boost — like Facebook Ads Manager.",
            })}
          </p>
        </div>
        <div className="fb-country-pill fb-country-pill-compact mb-0" data-testid="boost-country-lock">
          <Globe2 className="h-4 w-4 text-emerald-600" />
          <span className="text-base leading-none">{flag}</span>
          <span className="font-semibold text-sm">{country || "—"}</span>
        </div>
      </div>

      {/* Facebook-style mode cards */}
      <div className="fb-mode-grid" role="radiogroup" aria-label={t("boost.audienceMode", { defaultValue: "Audience mode" })}>
        <button
          type="button"
          role="radio"
          aria-checked={!isCustom}
          className={cn("fb-mode-card", !isCustom && "on")}
          onClick={() => setMode("advantage_plus")}
          data-testid="boost-audience-tab-automatic"
        >
          <span className="fb-mode-radio" aria-hidden />
          <span className="fb-mode-body">
            <span className="fb-mode-label">
              <Sparkles className="h-3.5 w-3.5" />
              {t("boost.tabAutomatic", { defaultValue: "Advantage+" })}
            </span>
            <span className="fb-mode-desc">
              {t("boost.advantagePlusSub", {
                defaultValue: "Deliver across your eligible campaign country.",
              })}
            </span>
          </span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={isCustom}
          className={cn("fb-mode-card", isCustom && "on")}
          onClick={() => setMode("custom")}
          data-testid="boost-audience-tab-manual"
        >
          <span className="fb-mode-radio" aria-hidden />
          <span className="fb-mode-body">
            <span className="fb-mode-label">
              <MapPin className="h-3.5 w-3.5" />
              {t("boost.tabManual", { defaultValue: "Locations" })}
            </span>
            <span className="fb-mode-desc">
              {t("boost.locationsModeSub", {
                defaultValue: "Include cities, communes, or regions — add several, remove before submit.",
              })}
            </span>
          </span>
        </button>
      </div>

      {!isCustom ? (
        <div className="fb-auto-card" data-testid="boost-advantage-card">
          <p className="font-bold text-sm text-slate-900">
            {t("boost.advantagePlus", { defaultValue: "Nationwide audience" })}
          </p>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            {t("boost.advantagePlusDetail", {
              defaultValue:
                "Flexa delivers in your eligible country without pinning to a city. Switch to Locations for Facebook-style zone targeting.",
            })}
          </p>
          {reachCard}
        </div>
      ) : (
        <div ref={geoSectionRef} className="fb-audience-split" data-testid="boost-geo-section">
          {/* LEFT — controls (Facebook form column) */}
          <div className="fb-audience-form">
            <section className="fb-audience-section" data-testid="boost-include-locations">
              <div className="fb-section-head">
                <h3 className="fb-section-title">
                  {t("boost.includeLocations", { defaultValue: "Locations" })}
                </h3>
                <span className="fb-section-badge">
                  {t("boost.include", { defaultValue: "Include" })}
                </span>
              </div>
              <p className="fb-section-hint">
                {t("boost.includeLocationsHint", {
                  defaultValue:
                    "Type a zone name (e.g. Jérémie, Delmas, West Palm Beach). Select suggestions to add several zones, then remove any before you submit.",
                })}
              </p>
              <LocationAutocomplete
                country={country}
                selected={audPlaces}
                onChange={syncPlaces}
                showSelected
                placeholder={t("boost.searchLocationsPlaceholder", {
                  defaultValue: "Search cities, communes, regions…",
                })}
              />
            </section>

            <section className="fb-audience-section">
              <div className="fb-section-head">
                <h3 className="fb-section-title">
                  {t("boost.targetRadius", { defaultValue: "Radius" })}
                </h3>
                <span className="text-sm font-bold text-emerald-700" data-testid="boost-radius-value">
                  {radiusClamped} km
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={50}
                step={1}
                value={radiusClamped}
                onChange={(e) => setAudRadiusKm(Number(e.target.value))}
                className="w-full accent-emerald-600"
                data-testid="boost-radius-slider"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {RADIUS_OPTIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={cn("fb-chip", radiusClamped === r && "on")}
                    onClick={() => setAudRadiusKm(r)}
                  >
                    {r} km
                  </button>
                ))}
              </div>
            </section>

            <section className="fb-audience-section fb-demo-row">
              <div>
                <label className="fb-label">{t("boost.ageRange", { defaultValue: "Age" })}</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={18}
                    max={64}
                    value={ageMin}
                    onChange={(e) => setAgeMin(Math.min(Number(e.target.value) || 18, ageMax - 1))}
                    className="fb-input w-20 text-center"
                  />
                  <span className="text-slate-400">–</span>
                  <input
                    type="number"
                    min={19}
                    max={65}
                    value={ageMax}
                    onChange={(e) => setAgeMax(Math.max(Number(e.target.value) || 65, ageMin + 1))}
                    className="fb-input w-20 text-center"
                  />
                </div>
              </div>
              <div>
                <label className="fb-label">{t("boost.gender", { defaultValue: "Gender" })}</label>
                <div className="fb-seg">
                  {([
                    ["all", t("boost.genderAll", { defaultValue: "All" })],
                    ["male", t("boost.genderMale", { defaultValue: "Men" })],
                    ["female", t("boost.genderFemale", { defaultValue: "Women" })],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={cn("fb-seg-btn", gender === id && "on")}
                      onClick={() => setGender(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <button
              type="button"
              className="fb-util-btn"
              onClick={() => setShowAdvanced((v) => !v)}
              data-testid="boost-geo-advanced-toggle"
            >
              {showAdvanced
                ? t("boost.hideDeptTools", { defaultValue: "Hide department tools" })
                : t("boost.showDeptTools", { defaultValue: "Browse departments / communes" })}
            </button>

            {showAdvanced && isHaiti && (
              <div className="fb-advanced-box space-y-3">
                <div className="fb-seg" role="tablist" aria-label={t("boost.geoLevelAria", { defaultValue: "Geographic level" })}>
                  {([
                    ["country", t("boost.geoCountry", { defaultValue: "Country" })],
                    ["department", t("boost.geoDepartment", { defaultValue: "Department" })],
                    ["city", t("boost.geoCity", { defaultValue: "City" })],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={cn("fb-seg-btn", geoLevel === id && "on")}
                      onClick={() => setGeoLevel(id)}
                      data-testid={`boost-geo-level-${id}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {geoLevel === "country" && (
                  <div className="fb-auto-card">
                    <p className="text-sm font-semibold">
                      {t("boost.entireCountry", { defaultValue: "Entire country" })}: {country}
                    </p>
                    <button
                      type="button"
                      className="fb-util-btn mt-2"
                      onClick={selectAllDepartments}
                      data-testid="boost-select-all-country"
                    >
                      {t("boost.selectAllDepartments", { defaultValue: "Select All" })}
                    </button>
                  </div>
                )}

                {geoLevel === "department" && (
                  <>
                    <HaitiDepartmentsMap
                      selected={audStates}
                      onToggle={toggleDepartment}
                      invalid={!!geoError}
                    />
                    <div className="fb-util-row">
                      <button type="button" className="fb-util-btn" onClick={selectAllDepartments} data-testid="boost-select-all-depts">
                        {t("boost.selectAll", { defaultValue: "Select All" })}
                      </button>
                      <button type="button" className="fb-util-btn" onClick={clearAllDepartments} data-testid="boost-clear-all-depts">
                        {t("boost.clearAll", { defaultValue: "Clear All" })}
                      </button>
                    </div>
                    {audStates.length > 0 && (
                      <div className="fb-selected-tags" data-testid="boost-selected-departments">
                        <span className="text-xs font-semibold text-slate-500">
                          {t("boost.selectedDepartments", {
                            defaultValue: "Selected Departments ({{count}})",
                            count: audStates.length,
                          })}
                        </span>
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {audStates.map((d) => (
                            <span key={d} className="fb-tag">
                              {d}
                              <button type="button" aria-label={`Remove ${d}`} onClick={() => toggleDepartment(d)}>
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {geoLevel === "city" && (
                  <>
                    {audStates.length === 0 && (
                      <p className="text-xs text-slate-500">
                        {t("boost.selectDepartmentFirst", { defaultValue: "Select a department to see communes." })}
                      </p>
                    )}
                    {audStates.length === 1 && (
                      <MobileSelect
                        value={primaryState}
                        onValueChange={(v) => { setAudStates(v ? [v] : []); setAudCities([]); onGeoErrorClear?.(); }}
                        placeholder={t("boost.selectDepartment")}
                        options={HAITI_DEPARTMENTS.map((d) => ({ value: d, label: d }))}
                        data-testid="select-audience-state"
                      />
                    )}
                    <div className="fb-search">
                      <Search className="h-4 w-4 text-slate-400" />
                      <input
                        value={cityQuery}
                        onChange={(e) => setCityQuery(e.target.value)}
                        placeholder={t("boost.searchCity", { defaultValue: "Search commune / city" })}
                        className="fb-search-input"
                      />
                    </div>
                    <div className="fb-check-list" data-testid="boost-commune-list">
                      {filteredCommunes.map((city) => {
                        const on = audCities.includes(city);
                        return (
                          <button
                            key={city}
                            type="button"
                            className={cn("fb-check-row", on && "on")}
                            onClick={() => toggleCity(city)}
                          >
                            <span className={cn("fb-check", on && "on")}>
                              {on ? <Check className="h-3 w-3" /> : null}
                            </span>
                            {city}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {geoError && (
              <div className="fb-inline-error" role="alert" data-testid="boost-geo-error">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{geoError}</span>
              </div>
            )}

            <div className="fb-selected-footer" data-testid="boost-selected-count">
              <MapPin className="h-4 w-4 text-emerald-600" />
              <span>
                {t("boost.selectedLocationsCount", {
                  defaultValue: "{{count}} selected locations",
                  count: selectedCount,
                })}
              </span>
            </div>

            {/* Estimate under form on mobile only */}
            <div className="fb-reach-mobile-only">{reachCard}</div>
          </div>

          {/* RIGHT — map column (Facebook desktop) */}
          <aside className="fb-audience-mapcol" data-testid="boost-audience-tab-map">
            <div className="fb-map-sticky">
              <div className="fb-section-head">
                <h3 className="fb-section-title">
                  {t("boost.tabMap", { defaultValue: "Map" })}
                </h3>
                <span className="text-[11px] text-slate-400">
                  {t("boost.mapDropHint", { defaultValue: "Drop pin · draw area" })}
                </span>
              </div>
              <GeoTargetingMap
                places={audPlaces}
                radiusKm={radiusClamped}
                onRadiusChange={setAudRadiusKm}
                onAddManualPlace={addManualPlace}
                country={country}
              />
              <div className="fb-reach-desktop-only">{reachCard}</div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
});
