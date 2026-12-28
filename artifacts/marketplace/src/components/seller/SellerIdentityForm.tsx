import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { SellerVerificationBadges } from "@/components/seller/SellerVerificationBadges";
import {
  fetchBusinessDocsForCountry,
  fetchSellerVerificationStatus,
  skipBusinessDocs,
  submitSellerVerification,
  type IntlBusinessDoc,
  type SellerBadges,
  type SellerVerificationModule,
} from "@/lib/sellerVerificationApi";
import { prefersDesktopFilePicker } from "@/lib/desktopMedia";

const ID_TYPES = [
  { id: "national_id", en: "National ID", fr: "Carte d'identité", ht: "Kat idantite", es: "Documento nacional" },
  { id: "passport", en: "Passport", fr: "Passeport", ht: "Paspò", es: "Pasaporte" },
  { id: "driving_license", en: "Driver’s license", fr: "Permis de conduire", ht: "Lisans chofè", es: "Licencia de conducir" },
] as const;

type Props = {
  module: SellerVerificationModule;
  shellTitle?: string;
};

function labelForLang(row: (typeof ID_TYPES)[number], lang: string) {
  const l = lang.slice(0, 2).toLowerCase();
  if (l === "fr") return row.fr;
  if (l === "ht") return row.ht;
  if (l === "es") return row.es;
  return row.en;
}

function businessAddressLabel(module: SellerVerificationModule, t: (key: string, opts?: Record<string, string>) => string) {
  if (module === "services") {
    return t("sellerVerification.businessAddressServices", { defaultValue: "Business address" });
  }
  if (module === "beauty") {
    return t("sellerVerification.businessAddressBeauty", { defaultValue: "Business / studio address" });
  }
  if (module === "autoparts") {
    return t("sellerVerification.businessAddressAutoparts", { defaultValue: "Business / store address" });
  }
  return t("sellerVerification.businessAddress", { defaultValue: "Business / warehouse address" });
}

export function SellerIdentityForm({ module }: Props) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || "en").slice(0, 2);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [badges, setBadges] = useState<SellerBadges | null>(null);
  const [canReuseKyc, setCanReuseKyc] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [identityStatus, setIdentityStatus] = useState<string | null>(null);
  const [requirePhysicalPresence, setRequirePhysicalPresence] = useState(true);
  const [serviceDomain, setServiceDomain] = useState<"local" | "digital" | "both" | null>(null);

  const [entityType, setEntityType] = useState<"individual" | "registered_business">("individual");
  const [legalFullName, setLegalFullName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [countryOfResidence, setCountryOfResidence] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [idDocumentType, setIdDocumentType] = useState("national_id");
  const [reuseMarketKyc, setReuseMarketKyc] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [commercialConfirmed, setCommercialConfirmed] = useState(false);

  const [bizDocs, setBizDocs] = useState<IntlBusinessDoc[]>([]);
  const [bizNote, setBizNote] = useState("");
  const [selectedBizKey, setSelectedBizKey] = useState("");
  const [skipBiz, setSkipBiz] = useState(true);

  const [idFile, setIdFile] = useState<File | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [bizFile, setBizFile] = useState<File | null>(null);
  const [idPreview, setIdPreview] = useState<string | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const selfieRef = useRef<HTMLInputElement>(null);
  const idRef = useRef<HTMLInputElement>(null);
  const bizRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchSellerVerificationStatus(module)
      .then((data) => {
        if (cancelled) return;
        setBadges(data.badges);
        const canReuse = !!(data.marketKyc?.canReuse || (data as any).priorIdentity?.canReuse);
        setCanReuseKyc(canReuse);
        setReuseMarketKyc(canReuse);
        setPhoneVerified(!!data.account.phoneVerified);
        setEmailVerified(!!data.account.emailVerified);
        setPhone(data.account.phone || "");
        setEmail(data.account.email || "");
        setCountryOfResidence(data.account.country || "");
        if (data.account.dateOfBirth) {
          const dob = String(data.account.dateOfBirth).slice(0, 10);
          setDateOfBirth(dob);
        }
        const needPhysical = module === "services" ? data.requirePhysicalPresence !== false : true;
        setRequirePhysicalPresence(needPhysical);
        setServiceDomain(data.serviceDomain ?? null);
        if (needPhysical) {
          if (data.account.latitude != null) setLatitude(String(data.account.latitude));
          if (data.account.longitude != null) setLongitude(String(data.account.longitude));
        }
        const p = data.profile as any;
        if (p) {
          setIdentityStatus(p.identityStatus || null);
          setEntityType(p.entityType === "registered_business" ? "registered_business" : "individual");
          setLegalFullName(p.legalFullName || "");
          setTradeName(p.tradeName || "");
          setBusinessAddress(p.businessAddress || "");
          if (p.dateOfBirth) setDateOfBirth(String(p.dateOfBirth).slice(0, 10));
          if (p.countryOfResidence) setCountryOfResidence(p.countryOfResidence);
          if (needPhysical) {
            if (p.latitude != null) setLatitude(String(p.latitude));
            if (p.longitude != null) setLongitude(String(p.longitude));
          }
          setTermsAccepted(!!p.termsAcceptedAt);
          setCommercialConfirmed(!!p.commercialActivityConfirmedAt);
          setSkipBiz(p.businessStatus === "skipped" || p.businessStatus === "not_applicable");
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [module]);

  useEffect(() => {
    if (!countryOfResidence.trim()) {
      setBizDocs([]);
      return;
    }
    let cancelled = false;
    fetchBusinessDocsForCountry(countryOfResidence, lang)
      .then((data) => {
        if (cancelled) return;
        setBizDocs(data.documents || []);
        setBizNote(data.note || "");
        if (data.documents?.[0] && !selectedBizKey) {
          setSelectedBizKey(data.documents[0].documentKey);
        }
      })
      .catch(() => {
        if (!cancelled) setBizDocs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [countryOfResidence, lang]);

  // Any prior Flexa identity (restaurant, Market KYC, seller profile, etc.)
  // unlocks Services — no second ID/selfie pass.
  const alreadyVerified =
    identityStatus === "verified" || !!badges?.identityVerified || canReuseKyc;

  const clientMissing = useMemo(() => {
    if (alreadyVerified) return [] as string[];
    const m: string[] = [];
    if (legalFullName.trim().length < 2) m.push("legalFullName");
    if (!dateOfBirth) m.push("dateOfBirth");
    else {
      const age = ageFromDob(dateOfBirth);
      if (age == null) m.push("dateOfBirth");
      else if (age < 0) m.push("dateOfBirthFuture");
      else if (age < 18) m.push("minimumAge18");
    }
    if (!phone.trim()) m.push("phone");
    if (!phoneVerified) m.push("phoneVerified");
    if (!email.trim() || !emailVerified) m.push("emailVerified");
    if (!countryOfResidence.trim()) m.push("countryOfResidence");
    if (tradeName.trim().length < 2) m.push("tradeName");
    if (requirePhysicalPresence) {
      if (businessAddress.trim().length < 3) m.push("businessAddress");
      if (!latitude || !longitude || !Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) {
        m.push("gpsLocation");
      }
    }
    if (!reuseMarketKyc && !idFile) m.push("idDocument");
    if (!reuseMarketKyc && !selfieFile) m.push("selfie");
    if (!termsAccepted) m.push("termsAccepted");
    if (!commercialConfirmed) m.push("commercialActivityConfirmed");
    return m;
  }, [
    alreadyVerified,
    legalFullName,
    dateOfBirth,
    phone,
    phoneVerified,
    email,
    emailVerified,
    countryOfResidence,
    tradeName,
    businessAddress,
    latitude,
    longitude,
    requirePhysicalPresence,
    reuseMarketKyc,
    idFile,
    selfieFile,
    termsAccepted,
    commercialConfirmed,
  ]);

  const canSubmit = clientMissing.length === 0 && !busy && !alreadyVerified;

  function pick(file: File | undefined, setF: (f: File | null) => void, setP: (u: string | null) => void) {
    if (!file) return;
    setF(file);
    if (file.type.startsWith("image/")) setP(URL.createObjectURL(file));
    else setP(null);
  }

  function captureGps() {
    if (!navigator.geolocation) {
      setError(t("sellerVerification.gpsUnsupported", { defaultValue: "Geolocation is not available on this device." }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(String(pos.coords.latitude));
        setLongitude(String(pos.coords.longitude));
        setError(null);
      },
      () => setError(t("sellerVerification.gpsDenied", { defaultValue: "Could not read GPS. Allow location access or enter coordinates." })),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function onSubmit() {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    setDoneMsg(null);
    try {
      const fd = new FormData();
      fd.append("module", module);
      fd.append("entityType", entityType);
      fd.append("legalFullName", legalFullName.trim());
      fd.append("dateOfBirth", dateOfBirth);
      fd.append("phone", phone.trim());
      fd.append("email", email.trim());
      fd.append("countryOfResidence", countryOfResidence.trim());
      fd.append("tradeName", tradeName.trim());
      fd.append("businessAddress", requirePhysicalPresence ? businessAddress.trim() : "");
      if (requirePhysicalPresence && latitude) fd.append("latitude", latitude);
      if (requirePhysicalPresence && longitude) fd.append("longitude", longitude);
      if (module === "services" && serviceDomain) fd.append("serviceDomain", serviceDomain);
      fd.append("idDocumentType", idDocumentType);
      fd.append("reuseMarketKyc", reuseMarketKyc && canReuseKyc ? "true" : "false");
      fd.append("termsAccepted", "true");
      fd.append("commercialActivityConfirmed", "true");
      fd.append("skipBusinessDocs", skipBiz || !bizFile ? "true" : "false");
      if (!reuseMarketKyc || !canReuseKyc) {
        if (idFile) fd.append("idDocument", idFile);
        if (selfieFile) fd.append("selfie", selfieFile);
      }
      if (!skipBiz && bizFile && selectedBizKey) {
        fd.append("businessDocumentKey", selectedBizKey);
        fd.append("businessDocument", bizFile);
        fd.set("skipBusinessDocs", "false");
      }
      const res = await submitSellerVerification(fd);
      setDoneMsg(res.message || t("sellerVerification.submitted", { defaultValue: "Submitted." }));
      setIdentityStatus(res.profile?.identityStatus || null);
      setBadges({
        identityVerified: res.profile?.identityStatus === "verified",
        businessVerified: res.profile?.businessStatus === "verified",
        warehouseVerified: badges?.warehouseVerified || false,
        storeVerified: badges?.storeVerified || false,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Submit failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSkipBizOnly() {
    setBusy(true);
    setError(null);
    try {
      await skipBusinessDocs();
      setSkipBiz(true);
      setBizFile(null);
      setDoneMsg(t("sellerVerification.bizSkipped", { defaultValue: "Business documents skipped. You can add them later." }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Skip failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>;
  }

  return (
    <div className="space-y-6">
      <SellerVerificationBadges badges={badges} />

      {alreadyVerified && (
        <p
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
          data-testid="seller-verification-already-verified"
        >
          {t("sellerVerification.alreadyVerified", {
            defaultValue:
              "Your Flexa identity is already verified (including restaurant). No new ID or selfie is required for digital Services.",
          })}
        </p>
      )}

      {identityStatus && !alreadyVerified && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {t("sellerVerification.identityStatus", { defaultValue: "Identity status" })}: <strong>{identityStatus}</strong>
        </p>
      )}

      {!alreadyVerified && (
      <section className="space-y-3">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
          {t("sellerVerification.requiredSection", { defaultValue: "Required identity information" })}
        </h3>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold">
            {t("sellerVerification.entityType", { defaultValue: "Activity type" })}
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value as "individual" | "registered_business")}
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            >
              <option value="individual">{t("sellerVerification.individual", { defaultValue: "Individual Seller" })}</option>
              <option value="registered_business">
                {t("sellerVerification.registeredBusiness", { defaultValue: "Registered Business" })}
              </option>
            </select>
          </label>
          <label className="block text-sm font-semibold">
            {t("sellerVerification.legalFullName", { defaultValue: "Full legal name" })} *
            <input value={legalFullName} onChange={(e) => setLegalFullName(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm font-semibold">
            {t("sellerVerification.dateOfBirth", { defaultValue: "Date of birth" })} * (18+)
            <input type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm font-semibold">
            {t("sellerVerification.phone", { defaultValue: "Verified phone" })} *
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" />
            <span className={`mt-1 block text-xs ${phoneVerified ? "text-emerald-700" : "text-amber-700"}`}>
              {phoneVerified
                ? t("sellerVerification.phoneOk", { defaultValue: "Phone verified" })
                : t("sellerVerification.phoneNeeded", { defaultValue: "Verify your phone in account settings first." })}
            </span>
          </label>
          <label className="block text-sm font-semibold">
            {t("sellerVerification.email", { defaultValue: "Verified email" })} *
            <input value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" />
            <span className={`mt-1 block text-xs ${emailVerified ? "text-emerald-700" : "text-amber-700"}`}>
              {emailVerified
                ? t("sellerVerification.emailOk", { defaultValue: "Email on account" })
                : t("sellerVerification.emailNeeded", { defaultValue: "Add a verified email to your account." })}
            </span>
          </label>
          <label className="block text-sm font-semibold">
            {t("sellerVerification.country", { defaultValue: "Country of residence" })} *
            <input value={countryOfResidence} onChange={(e) => setCountryOfResidence(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" placeholder="Haiti, United States…" />
          </label>
          <label className="block text-sm font-semibold">
            {t("sellerVerification.tradeName", { defaultValue: "Trade name" })} *
            <input value={tradeName} onChange={(e) => setTradeName(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" />
          </label>
          {requirePhysicalPresence ? (
            <>
          <label className="block text-sm font-semibold sm:col-span-2">
            {businessAddressLabel(module, t)} *
            <input value={businessAddress} onChange={(e) => setBusinessAddress(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm font-semibold">
            {t("sellerVerification.latitude", { defaultValue: "GPS latitude" })} *
            <input value={latitude} onChange={(e) => setLatitude(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm font-semibold">
            {t("sellerVerification.longitude", { defaultValue: "GPS longitude" })} *
            <input value={longitude} onChange={(e) => setLongitude(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" />
          </label>
            </>
          ) : (
            <p className="sm:col-span-2 text-xs text-muted-foreground" data-testid="seller-verification-digital-no-gps">
              {t("sellerVerification.digitalNoPhysical", {
                defaultValue: "Digital services: physical shop address and GPS are not required.",
              })}
            </p>
          )}
        </div>
        {requirePhysicalPresence ? (
        <button type="button" onClick={captureGps} className="rounded-lg border px-3 py-1.5 text-xs font-bold">
          {t("sellerVerification.captureGps", { defaultValue: "Use current GPS location" })}
        </button>
        ) : null}

        {canReuseKyc && (
          <label className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
            <input type="checkbox" checked={reuseMarketKyc} onChange={(e) => setReuseMarketKyc(e.target.checked)} className="mt-1" />
            <span>
              {t("sellerVerification.reuseKyc", {
                defaultValue: "Reuse my verified Flexa identity from any module (ID + selfie).",
              })}
            </span>
          </label>
        )}

        {(!reuseMarketKyc || !canReuseKyc) && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              {t("sellerVerification.idType", { defaultValue: "ID document type" })} *
              <select value={idDocumentType} onChange={(e) => setIdDocumentType(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm">
                {ID_TYPES.map((d) => (
                  <option key={d.id} value={d.id}>{labelForLang(d, lang)}</option>
                ))}
              </select>
            </label>
            <div />
            <label className="block text-sm font-semibold">
              {t("sellerVerification.idDocument", { defaultValue: "Valid ID document" })} *
              <div className="mt-1 flex flex-wrap gap-2">
                <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-bold" onClick={() => idRef.current?.click()}>
                  {t("sellerVerification.uploadDocument", { defaultValue: "Upload Document" })}
                </button>
                <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-bold" onClick={() => idRef.current?.click()}>
                  {t("sellerVerification.takePhoto", { defaultValue: "Take Photo" })}
                </button>
              </div>
              <input
                ref={idRef}
                type="file"
                accept="image/*,application/pdf"
                {...(prefersDesktopFilePicker() ? {} : { capture: "environment" as const })}
                className="hidden"
                onChange={(e) => pick(e.target.files?.[0], setIdFile, setIdPreview)}
              />
              {idPreview && <img src={idPreview} alt="" className="mt-2 h-28 w-full rounded-lg object-cover" />}
              {idFile && !idPreview && <p className="mt-1 text-xs text-muted-foreground">{idFile.name}</p>}
            </label>
            <label className="block text-sm font-semibold">
              {t("sellerVerification.selfie", { defaultValue: "Verification selfie" })} *
              <div className="mt-1 flex flex-wrap gap-2">
                <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-bold" onClick={() => selfieRef.current?.click()}>
                  {t("sellerVerification.takePhoto", { defaultValue: "Take Photo" })}
                </button>
                <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-bold" onClick={() => selfieRef.current?.click()}>
                  {t("sellerVerification.uploadDocument", { defaultValue: "Upload Document" })}
                </button>
              </div>
              <input
                ref={selfieRef}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={(e) => pick(e.target.files?.[0], setSelfieFile, setSelfiePreview)}
              />
              {selfiePreview && <img src={selfiePreview} alt="" className="mt-2 h-28 w-full rounded-lg object-cover" />}
            </label>
          </div>
        )}

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} className="mt-1" />
          <span>
            {t("sellerVerification.acceptTerms", { defaultValue: "I accept the Terms of Service." })} *
            {" "}
            <Link href="/terms" className="underline">{t("sellerVerification.viewTerms", { defaultValue: "View terms" })}</Link>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={commercialConfirmed} onChange={(e) => setCommercialConfirmed(e.target.checked)} className="mt-1" />
          <span>
            {t("sellerVerification.confirmCommercial", {
              defaultValue: "I confirm that I conduct commercial activity and the information provided is accurate.",
            })}{" "}
            *
          </span>
        </label>
      </section>
      )}

      <section className="space-y-3 rounded-2xl border border-dashed border-amber-300 bg-amber-50/40 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wide text-amber-900">
            {t("sellerVerification.optionalBizSection", { defaultValue: "Commercial documents" })}
          </h3>
          <span className="rounded bg-amber-200 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-950">
            {t("sellerVerification.optional", { defaultValue: "Optional" })}
          </span>
        </div>
        <p className="text-xs text-amber-950/80">
          {t("sellerVerification.optionalBizHint", {
            defaultValue:
              "Not required to complete identity verification or activate your seller account. Individual Sellers are never required to form an LLC.",
          })}
        </p>
        {bizNote && <p className="text-xs text-muted-foreground">{bizNote}</p>}

        {bizDocs.length > 0 && (
          <label className="block text-sm font-semibold">
            {t("sellerVerification.bizDocType", { defaultValue: "Document type for your country" })}
            <select
              value={selectedBizKey}
              onChange={(e) => {
                setSelectedBizKey(e.target.value);
                setSkipBiz(false);
              }}
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            >
              {bizDocs.map((d) => (
                <option key={d.documentKey} value={d.documentKey}>
                  {d.officialName} — {d.label} ({d.optionalLabel || "Optional"})
                </option>
              ))}
            </select>
            {bizDocs.find((d) => d.documentKey === selectedBizKey)?.explanation && (
              <span className="mt-1 block text-xs font-normal text-muted-foreground">
                {bizDocs.find((d) => d.documentKey === selectedBizKey)?.explanation}
              </span>
            )}
          </label>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="seller-verification-biz-photo"
            className="rounded-lg border bg-white px-3 py-1.5 text-xs font-bold"
            onClick={() => {
              setSkipBiz(false);
              bizRef.current?.click();
            }}
          >
            {t("sellerVerification.addPhoto", { defaultValue: "Add photo" })}
          </button>
          <button
            type="button"
            className="rounded-lg border bg-white px-3 py-1.5 text-xs font-bold"
            onClick={() => {
              setSkipBiz(true);
              setBizFile(null);
            }}
          >
            {t("sellerVerification.skipForNow", { defaultValue: "Skip for Now" })}
          </button>
          <button type="button" className="rounded-lg border bg-white px-3 py-1.5 text-xs font-bold" onClick={onSkipBizOnly}>
            {t("sellerVerification.addLater", { defaultValue: "Add Later" })}
          </button>
        </div>
        <input
          ref={bizRef}
          type="file"
          accept="image/*,application/pdf"
          {...(prefersDesktopFilePicker() ? {} : { capture: "environment" as const })}
          className="hidden"
          onChange={(e) => {
            pick(e.target.files?.[0], setBizFile, () => undefined);
            setSkipBiz(false);
          }}
        />
        {bizFile && <p className="text-xs font-semibold text-emerald-800">{bizFile.name}</p>}
        {skipBiz && (
          <p className="text-xs text-muted-foreground">
            {t("sellerVerification.skippingBiz", { defaultValue: "Skipping optional commercial documents." })}
          </p>
        )}
      </section>

      {clientMissing.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <p className="font-bold">{t("sellerVerification.missingTitle", { defaultValue: "Missing required fields" })}</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {clientMissing.map((k) => (
              <li key={k}>{t(`sellerVerification.missing.${k}`, { defaultValue: k })}</li>
            ))}
          </ul>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {doneMsg && <p className="text-sm font-semibold text-emerald-800">{doneMsg}</p>}

      {!alreadyVerified && (
      <button
        type="button"
        disabled={!canSubmit}
        onClick={onSubmit}
        className="rounded-xl bg-[hsl(24,90%,45%)] px-5 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy
          ? t("common.loading", { defaultValue: "Loading…" })
          : t("sellerVerification.submit", { defaultValue: "Submit" })}
      </button>
      )}
    </div>
  );
}

function ageFromDob(dob: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return null;
  const birth = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  if (birth.getTime() > Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) {
    return -1;
  }
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const md = now.getUTCMonth() - birth.getUTCMonth();
  if (md < 0 || (md === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}
