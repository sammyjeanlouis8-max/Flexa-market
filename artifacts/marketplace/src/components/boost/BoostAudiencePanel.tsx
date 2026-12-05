import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Check, Globe2, MapPin, Search } from "lucide-react";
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
  const [tab, setTab] = useState<AudienceTab>(audienceType === "custom" ? "map" : "automatic");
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

  const switchTab = (next: AudienceTab) => {
    setTab(next);
    if (next === "automatic") onAudienceType("advantage_plus");
    else onAudienceType("custom");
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

  const removePlace = (id: string) => {
    syncPlaces(audPlaces.filter((p) => p.id !== id));
  };

  const sizeDots = estimatedSize === "large" ? 3 : estimatedSize === "medium" ? 2 : 1;
  const selectedCount = Math.max(
    audPlaces.length,
    audCities.length,
    audStates.length > 0 && audPlaces.length === 0 ? audStates.length : 0,
  );
  const radiusClamped = Math.min(50, Math.max(1, Math.round(audRadiusKm) || 10));

  return (
    <div className="fb-audience" data-testid="boost-audience-panel">
      <div className="fb-tabs" role="tablist">
        {([
          ["automatic", t("boost.tabAutomatic", { defaultValue: "Automatic" })],
          ["manual", t("boost.tabManual", { defaultValue: "Manual" })],
          ["map", t("boost.tabMap", { defaultValue: "Map" })],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={cn("fb-tab", tab === id && "on")}
            onClick={() => switchTab(id)}
            data-testid={`boost-audience-tab-${id}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "automatic" && (
        <div className="fb-auto-card">
          <p className="font-bold text-sm text-slate-900">
            {t("boost.advantagePlus", { defaultValue: "Nationwide audience" })}
          </p>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            {t("boost.advantagePlusSub", {
              defaultValue: "Deliver across your eligible campaign country. Switch to Map for precise local targeting.",
            })}
          </p>
          <div className="fb-country-pill mt-3 mb-0">
            <span className="text-base leading-none">{flag}</span>
            <span className="font-semibold text-sm">{country || "—"}</span>
            <span className="text-[11px] text-slate-500 ml-auto">
              {t("boost.accountCountry", { defaultValue: "Eligible country" })}
            </span>
          </div>
        </div>
      )}

      {(tab === "manual" || tab === "map") && (
        <div ref={geoSectionRef} className="space-y-3" data-testid="boost-geo-section">
          <div>
            <p className="font-bold text-[1.05rem] text-slate-900 tracking-tight">
              {t("boost.audienceTargetingTitle", { defaultValue: "Audience targeting" })}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {t("boost.audienceTargetingSubtitle", {
                defaultValue: "Choose where your promotional video will appear.",
              })}
            </p>
          </div>

          <div>
            <p className="fb-label mb-1.5">
              {t("boost.geoCountry", { defaultValue: "Country" })}
            </p>
            <div className="fb-country-pill mb-0" data-testid="boost-country-lock">
              <Globe2 className="h-4 w-4 text-emerald-600" />
              <span className="text-base leading-none">{flag}</span>
              <span className="font-semibold text-sm">{country || "—"}</span>
              <span className="text-[11px] text-slate-400 ml-auto">
                {t("boost.countryLocked", { defaultValue: "Campaign eligibility" })}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="fb-label">
              {t("boost.searchLocations", { defaultValue: "Search locations" })}
            </label>
            <LocationAutocomplete
              country={country}
              selected={audPlaces}
              onChange={syncPlaces}
              showSelected={false}
              placeholder={t("boost.searchLocationsPlaceholder", {
                defaultValue: "Search city, commune or address...",
              })}
            />
          </div>

          {audPlaces.length > 0 && (
            <div data-testid="boost-selected-locations">
              <p className="fb-label mb-1.5">
                {t("boost.selectedLocations", { defaultValue: "Selected locations" })}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {audPlaces.map((p) => (
                  <span key={p.id} className="fb-tag fb-tag-green">
                    {p.name}
                    <button
                      type="button"
                      aria-label={t("boost.removeLocation", {
                        defaultValue: "Remove {{name}}",
                        name: p.name,
                      })}
                      onClick={() => removePlace(p.id)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          {tab === "map" && (
            <>
              <GeoTargetingMap
                places={audPlaces}
                radiusKm={radiusClamped}
                onRadiusChange={setAudRadiusKm}
                onAddManualPlace={addManualPlace}
                country={country}
              />
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="fb-label mb-0">
                    {t("boost.targetRadius", { defaultValue: "Target radius" })}
                  </label>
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
                <div className="flex justify-between text-[10px] text-slate-400 mt-0.5 px-0.5">
                  <span>1 km</span>
                  <span>25 km</span>
                  <span>50 km</span>
                </div>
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
              </div>
            </>
          )}

          <button
            type="button"
            className="fb-util-btn"
            onClick={() => setShowAdvanced((v) => !v)}
            data-testid="boost-geo-advanced-toggle"
          >
            {showAdvanced
              ? t("boost.hideDeptTools", { defaultValue: "Hide department tools" })
              : t("boost.showDeptTools", { defaultValue: "Department / commune tools" })}
          </button>

          {showAdvanced && isHaiti && (
            <>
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

              {(geoLevel === "department" || tab === "map") && (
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
            </>
          )}

          {geoError && (
            <div className="fb-inline-error" role="alert" data-testid="boost-geo-error">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{geoError}</span>
            </div>
          )}

          {tab === "manual" && (
            <>
              <label className="fb-label">{t("boost.ageRange", { defaultValue: "Age range" })}</label>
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
            </>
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
        </div>
      )}

      <div className="fb-reach-card">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t("boost.audienceSize", { defaultValue: "Eligible audience" })}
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
                defaultValue: "Based on real Flexa Market users — not a guarantee of delivery.",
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
    </div>
  );
});
