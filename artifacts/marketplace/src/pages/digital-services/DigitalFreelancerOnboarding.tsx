import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesNotice, ServicesShell } from "@/components/services/ServicesShell";
import {
  fetchMyDigitalFreelancerProfile,
  registerDigitalFreelancer,
  type DigitalFreelancerProfile,
} from "@/lib/digitalServicesApi";

function OnboardingBody() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [displayName, setDisplayName] = useState(user?.name || "");
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [skillsRaw, setSkillsRaw] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<DigitalFreelancerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchMyDigitalFreelancerProfile()
      .then((p) => {
        if (cancelled) return;
        setProfile(p);
        if (p) {
          setDisplayName(p.displayName || "");
          setHeadline(p.headline || "");
          setBio(p.bio || "");
          setSkillsRaw((p.skills || []).join(", "));
        }
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!displayName.trim()) {
      setError(t("digitalServices.nameRequired", { defaultValue: "Display name is required" }));
      return;
    }
    if (!termsAccepted && !profile) {
      setError(t("digitalServices.termsRequired", { defaultValue: "Please accept the terms to continue" }));
      return;
    }
    setSaving(true);
    try {
      const skills = skillsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const countryRaw = String(user?.country || "").trim();
      const countryCode = /^[A-Za-z]{2}$/.test(countryRaw) ? countryRaw.toUpperCase() : null;
      const res = await registerDigitalFreelancer({
        displayName: displayName.trim(),
        headline: headline.trim() || undefined,
        bio: bio.trim() || undefined,
        skills,
        country: countryCode,
        termsAccepted: true,
      });
      setProfile(res.profile);
    } catch (err: any) {
      setError(err?.message || t("digitalServices.registerFailed", { defaultValue: "Could not save profile" }));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>;
  }

  if (profile) {
    return (
      <div className="space-y-4">
        <ServicesNotice>
          {t("digitalServices.onboardingDoneNotice", {
            defaultValue: "Your freelancer profile is ready. Listing creation tools expand in a later phase.",
          })}
        </ServicesNotice>
        <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-5 space-y-2">
          <p className="text-lg font-extrabold text-[hsl(152,20%,14%)]">{profile.displayName}</p>
          {profile.headline && <p className="text-sm text-muted-foreground">{profile.headline}</p>}
          {profile.bio && <p className="text-sm whitespace-pre-wrap">{profile.bio}</p>}
          {!!profile.skills?.length && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {profile.skills.map((s) => (
                <span
                  key={s}
                  className="rounded-full bg-[hsl(152,35%,94%)] px-2.5 py-0.5 text-[11px] font-semibold text-[hsl(152,35%,30%)]"
                >
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/services/digital/browse"
            className="inline-flex rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
          >
            {t("digitalServices.browseCta", { defaultValue: "Browse gigs" })}
          </Link>
          <Link
            href="/services/digital"
            className="inline-flex rounded-xl border border-[hsl(152,20%,88%)] bg-white px-4 py-2.5 text-sm font-bold"
          >
            {t("digitalServices.backToHub", { defaultValue: "Digital Services hub" })}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <ServicesNotice>
        {t("digitalServices.onboardingStubNotice", {
          defaultValue: "Create a freelancer profile to offer remote digital services on Flexa.",
        })}
      </ServicesNotice>

      {error && (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}

      <label className="block space-y-1.5">
        <span className="text-xs font-bold text-[hsl(152,20%,20%)]">
          {t("digitalServices.displayName", { defaultValue: "Display name" })} *
        </span>
        <input
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[hsl(152,45%,50%)]"
          data-testid="digital-onboard-name"
          required
        />
      </label>

      <label className="block space-y-1.5">
        <span className="text-xs font-bold text-[hsl(152,20%,20%)]">
          {t("digitalServices.headline", { defaultValue: "Headline" })}
        </span>
        <input
          value={headline}
          onChange={(e) => setHeadline(e.target.value)}
          placeholder={t("digitalServices.headlinePlaceholder", {
            defaultValue: "e.g. Full-stack developer & UI designer",
          })}
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[hsl(152,45%,50%)]"
        />
      </label>

      <label className="block space-y-1.5">
        <span className="text-xs font-bold text-[hsl(152,20%,20%)]">
          {t("digitalServices.bio", { defaultValue: "Bio" })}
        </span>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          rows={4}
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[hsl(152,45%,50%)]"
        />
      </label>

      <label className="block space-y-1.5">
        <span className="text-xs font-bold text-[hsl(152,20%,20%)]">
          {t("digitalServices.skills", { defaultValue: "Skills (comma-separated)" })}
        </span>
        <input
          value={skillsRaw}
          onChange={(e) => setSkillsRaw(e.target.value)}
          placeholder="React, Figma, SEO"
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[hsl(152,45%,50%)]"
        />
      </label>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={termsAccepted}
          onChange={(e) => setTermsAccepted(e.target.checked)}
          data-testid="digital-onboard-terms"
        />
        <span>
          {t("digitalServices.terms", {
            defaultValue: "I agree to Flexa Digital Services terms and understand delivery is remote/digital only.",
          })}
        </span>
      </label>

      <button
        type="submit"
        disabled={saving}
        className="w-full rounded-xl bg-[hsl(152,45%,38%)] px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
        data-testid="digital-onboard-submit"
      >
        {saving
          ? t("common.saving", { defaultValue: "Saving…" })
          : t("digitalServices.registerCta", { defaultValue: "Create freelancer profile" })}
      </button>
    </form>
  );
}

export default function DigitalFreelancerOnboarding() {
  const { t } = useTranslation();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell
        title={t("digitalServices.onboardingTitle", { defaultValue: "Freelancer onboarding" })}
        subtitle={t("digitalServices.onboardingSubtitle", {
          defaultValue: "Set up your digital services profile",
        })}
      >
        <OnboardingBody />
      </ServicesShell>
    </ServicesPageGate>
  );
}
