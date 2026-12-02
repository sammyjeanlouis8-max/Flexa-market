import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  BadgeCheck,
  LifeBuoy,
  Phone,
  Share2,
  Shield,
  UserMinus,
  Users,
} from "lucide-react";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/contexts/auth";
import {
  addServicesTrustedContact,
  fetchServicesSafetyEligibility,
  fetchServicesTrustedContacts,
  reportServicesIncident,
  requestServicesEmergency,
  type ServicesSafetyEligibility,
  type ServicesTrustedContact,
} from "@/lib/servicesSafetyApi";
import { fetchMyServicesBookings, type ServicesBooking } from "@/lib/servicesApi";
import { cn } from "@/lib/utils";

const ACTIVE_STATUSES = new Set([
  "requested",
  "confirmed",
  "on_the_way",
  "arrived",
  "in_progress",
]);

export default function ServicesSafetyCenter() {
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell
        title="Safety Center"
        subtitle="Tools to stay safer before, during, and after a service booking."
      >
        <SafetyBody />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function SafetyBody() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [eligibility, setEligibility] = useState<ServicesSafetyEligibility | null>(null);
  const [contacts, setContacts] = useState<ServicesTrustedContact[]>([]);
  const [activeBookings, setActiveBookings] = useState<ServicesBooking[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [incidentBookingId, setIncidentBookingId] = useState("");
  const [incidentType, setIncidentType] = useState("safety");
  const [incidentDesc, setIncidentDesc] = useState("");
  const [incidentMsg, setIncidentMsg] = useState<string | null>(null);
  const [incidentBusy, setIncidentBusy] = useState(false);

  const [emergencyMsg, setEmergencyMsg] = useState("");
  const [emergencyAck, setEmergencyAck] = useState(false);
  const [emergencyResult, setEmergencyResult] = useState<string | null>(null);
  const [emergencyBusy, setEmergencyBusy] = useState(false);

  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactRel, setContactRel] = useState("");
  const [contactBusy, setContactBusy] = useState(false);
  const [contactMsg, setContactMsg] = useState<string | null>(null);
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchServicesSafetyEligibility().catch(() => null),
      fetchServicesTrustedContacts().catch(() => [] as ServicesTrustedContact[]),
      fetchMyServicesBookings().catch(() => [] as ServicesBooking[]),
    ]).then(([elig, cons, bookings]) => {
      if (cancelled) return;
      setEligibility(elig);
      setContacts(cons);
      setActiveBookings(bookings.filter((b) => ACTIVE_STATUSES.has(b.status)));
      setLoadError(null);
    }).catch((e: Error) => {
      if (!cancelled) setLoadError(e.message || t("services.loadError"));
    });
    return () => {
      cancelled = true;
    };
  }, [t]);

  async function submitIncident(e: React.FormEvent) {
    e.preventDefault();
    if (!incidentDesc.trim()) return;
    setIncidentBusy(true);
    setIncidentMsg(null);
    try {
      await reportServicesIncident({
        bookingId: incidentBookingId ? Number(incidentBookingId) : undefined,
        type: incidentType,
        description: incidentDesc.trim(),
      });
      setIncidentDesc("");
      setIncidentMsg(t("services.safetyIncidentSubmitted", { defaultValue: "Incident reported. Our team will review it." }));
    } catch (err) {
      setIncidentMsg(err instanceof Error ? err.message : t("services.loadError"));
    } finally {
      setIncidentBusy(false);
    }
  }

  async function submitEmergency(e: React.FormEvent) {
    e.preventDefault();
    if (!emergencyAck) return;
    setEmergencyBusy(true);
    setEmergencyResult(null);
    try {
      let latitude: number | null = null;
      let longitude: number | null = null;
      if (navigator.geolocation) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 6000 });
          });
          latitude = pos.coords.latitude;
          longitude = pos.coords.longitude;
        } catch {
          /* optional */
        }
      }
      await requestServicesEmergency({
        bookingId: activeBookings[0]?.id,
        message: emergencyMsg.trim() || undefined,
        shareLocation: true,
        latitude,
        longitude,
      });
      setEmergencyResult(
        t("services.safetyEmergencySubmitted", {
          defaultValue: "Emergency request sent. Call local emergency services now if you are in immediate danger.",
        }),
      );
      setEmergencyMsg("");
    } catch (err) {
      setEmergencyResult(err instanceof Error ? err.message : t("services.loadError"));
    } finally {
      setEmergencyBusy(false);
    }
  }

  async function addContact(e: React.FormEvent) {
    e.preventDefault();
    if (!contactName.trim() || !contactPhone.trim()) return;
    setContactBusy(true);
    setContactMsg(null);
    try {
      const { contact } = await addServicesTrustedContact({
        name: contactName.trim(),
        phone: contactPhone.trim(),
        relationship: contactRel.trim() || undefined,
      });
      setContacts((prev) => [...prev, contact]);
      setContactName("");
      setContactPhone("");
      setContactRel("");
      setContactMsg(t("services.safetyContactAdded", { defaultValue: "Trusted contact added." }));
    } catch (err) {
      setContactMsg(err instanceof Error ? err.message : t("services.loadError"));
    } finally {
      setContactBusy(false);
    }
  }

  async function shareBooking(booking: ServicesBooking) {
    const text = [
      `Flexa Services booking #${booking.id}`,
      booking.serviceNameSnapshot || "",
      new Date(booking.startsAt).toLocaleString(),
      `Status: ${booking.status}`,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Flexa Services booking", text });
      } else {
        await navigator.clipboard.writeText(text);
      }
      setShareMsg(t("services.shareCopied", { defaultValue: "Booking details shared / copied." }));
    } catch {
      setShareMsg(t("services.loadError"));
    }
  }

  const eligibilityFails = eligibility && eligibility.eligible === false;

  return (
    <div className="space-y-5" data-testid="services-safety-center">
      <div className="rounded-2xl border border-[hsl(152,25%,85%)] bg-white p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(152,45%,38%)] text-white">
            <Shield className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold">
              {t("services.safetyEligibilityTitle", { defaultValue: "Booking eligibility" })}
            </h3>
            {eligibility == null ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("services.safetyEligibilityPending", {
                  defaultValue: "Verification status will appear when the safety API is available.",
                })}
              </p>
            ) : eligibility.eligible ? (
              <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[hsl(152,45%,32%)]">
                <BadgeCheck className="h-3.5 w-3.5" />
                {t("services.safetyEligible", { defaultValue: "You meet verification requirements for bookings." })}
              </p>
            ) : (
              <div className="mt-1 space-y-2">
                <p className="text-xs text-[hsl(25,90%,35%)]">
                  {eligibility.message
                    || t("services.safetyEligibilityGate", {
                      defaultValue: "Complete identity and phone verification to book services.",
                    })}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(eligibility.requiresKyc || eligibility.kycVerified === false) && (
                    <Link
                      href="/kyc"
                      className="rounded-lg bg-[hsl(152,45%,38%)] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      {t("services.safetyGoKyc", { defaultValue: "Verify identity (KYC)" })}
                    </Link>
                  )}
                  {(eligibility.requiresPhone || eligibility.phoneVerified === false) && (
                    <Link
                      href="/settings/identity"
                      className="rounded-lg border border-[hsl(152,25%,80%)] px-3 py-1.5 text-xs font-bold text-[hsl(152,40%,30%)]"
                    >
                      {t("services.safetyGoPhone", { defaultValue: "Verify phone" })}
                    </Link>
                  )}
                </div>
              </div>
            )}
            {eligibilityFails && (
              <p className="mt-2 text-[11px] text-muted-foreground">
                {t("services.safetyVerifiedBadgeNote", {
                  defaultValue: "Verified badges show identity status only — documents stay private.",
                })}
              </p>
            )}
          </div>
        </div>
      </div>

      {activeBookings.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-extrabold">
            {t("services.safetyActiveBookings", { defaultValue: "Active bookings" })}
          </h3>
          {activeBookings.map((b) => (
            <article
              key={b.id}
              className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold">{b.serviceNameSnapshot || `Booking #${b.id}`}</p>
                  <p className="text-xs text-muted-foreground">{new Date(b.startsAt).toLocaleString()}</p>
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-[hsl(152,40%,35%)]">
                    {b.status.replace(/_/g, " ")}
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Link
                    href={`/services/bookings/${b.id}/pins`}
                    className="rounded-lg bg-[hsl(152,45%,38%)] px-2.5 py-1.5 text-center text-[11px] font-bold text-white"
                  >
                    {t("services.safetyEnterPins", { defaultValue: "Enter PINs" })}
                  </Link>
                  <button
                    type="button"
                    onClick={() => void shareBooking(b)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[hsl(152,20%,88%)] px-2.5 py-1.5 text-[11px] font-semibold"
                  >
                    <Share2 className="h-3 w-3" />
                    {t("services.share", { defaultValue: "Share" })}
                  </button>
                </div>
              </div>
            </article>
          ))}
          {shareMsg && <p className="text-xs text-muted-foreground">{shareMsg}</p>}
        </section>
      )}

      <section className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4 dark:border-orange-900/40 dark:bg-orange-950/20">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-orange-600" />
          <h3 className="text-sm font-extrabold text-orange-950 dark:text-orange-50">
            {t("services.safetyEmergencyTitle", { defaultValue: "Emergency request" })}
          </h3>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-orange-950/90 dark:text-orange-50/90">
          {t("services.safetyEmergencyDisclaimer", {
            defaultValue:
              "Automated monitoring runs continuously. Human emergency support availability depends on staffing — always call local emergency services when needed.",
          })}
        </p>
        <form className="mt-3 space-y-2" onSubmit={(e) => void submitEmergency(e)}>
          <textarea
            value={emergencyMsg}
            onChange={(e) => setEmergencyMsg(e.target.value)}
            rows={2}
            placeholder={t("services.safetyEmergencyPlaceholder", {
              defaultValue: "Optional details for Flexa support…",
            })}
            className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm outline-none"
          />
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              checked={emergencyAck}
              onChange={(e) => setEmergencyAck(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              {t("services.safetyEmergencyAck", {
                defaultValue: "I understand I should also call local emergency services if I am in danger.",
              })}
            </span>
          </label>
          <button
            type="submit"
            disabled={!emergencyAck || emergencyBusy}
            className={cn(
              "rounded-xl px-4 py-2.5 text-sm font-bold text-white",
              emergencyAck ? "bg-orange-600 hover:bg-orange-700" : "bg-orange-300",
            )}
          >
            {emergencyBusy
              ? t("services.loading")
              : t("services.safetyEmergencyCta", { defaultValue: "Request emergency help" })}
          </button>
          {emergencyResult && <p className="text-xs font-medium">{emergencyResult}</p>}
        </form>
      </section>

      <section className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-[hsl(152,40%,40%)]" />
          <h3 className="text-sm font-extrabold">
            {t("services.safetyIncidentTitle", { defaultValue: "Report an incident" })}
          </h3>
        </div>
        <form className="mt-3 space-y-2" onSubmit={(e) => void submitIncident(e)}>
          <select
            value={incidentBookingId}
            onChange={(e) => setIncidentBookingId(e.target.value)}
            className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
          >
            <option value="">
              {t("services.safetyIncidentNoBooking", { defaultValue: "No specific booking" })}
            </option>
            {activeBookings.map((b) => (
              <option key={b.id} value={b.id}>
                #{b.id} · {b.serviceNameSnapshot || b.status}
              </option>
            ))}
          </select>
          <select
            value={incidentType}
            onChange={(e) => setIncidentType(e.target.value)}
            className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
          >
            <option value="safety">Safety concern</option>
            <option value="harassment">Harassment</option>
            <option value="no_show">No-show / dispute</option>
            <option value="other">Other</option>
          </select>
          <textarea
            required
            value={incidentDesc}
            onChange={(e) => setIncidentDesc(e.target.value)}
            rows={3}
            placeholder={t("services.safetyIncidentPlaceholder", {
              defaultValue: "Describe what happened…",
            })}
            className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm outline-none"
          />
          <button
            type="submit"
            disabled={incidentBusy}
            className="rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
          >
            {incidentBusy ? t("services.loading") : t("services.safetyIncidentCta", { defaultValue: "Submit report" })}
          </button>
          {incidentMsg && <p className="text-xs text-muted-foreground">{incidentMsg}</p>}
        </form>
      </section>

      <section className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[hsl(152,40%,40%)]" />
          <h3 className="text-sm font-extrabold">
            {t("services.safetyTrustedContacts", { defaultValue: "Trusted contacts" })}
          </h3>
        </div>
        <ul className="mt-2 space-y-1.5">
          {contacts.length === 0 ? (
            <li className="text-xs text-muted-foreground">
              {t("services.safetyNoContacts", { defaultValue: "No trusted contacts yet." })}
            </li>
          ) : (
            contacts.map((c) => (
              <li key={c.id} className="flex items-center justify-between rounded-lg border border-[hsl(152,20%,90%)] px-2.5 py-1.5 text-sm">
                <span className="font-semibold">{c.name}</span>
                <span className="text-xs text-muted-foreground">{c.phone}</span>
              </li>
            ))
          )}
        </ul>
        <form className="mt-3 grid gap-2 sm:grid-cols-3" onSubmit={(e) => void addContact(e)}>
          <input
            required
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder={t("services.yourName", { defaultValue: "Name" })}
            className="rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
          />
          <input
            required
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder={t("services.yourPhone", { defaultValue: "Phone" })}
            className="rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
          />
          <input
            value={contactRel}
            onChange={(e) => setContactRel(e.target.value)}
            placeholder={t("services.safetyRelationship", { defaultValue: "Relationship (optional)" })}
            className="rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={contactBusy}
            className="rounded-xl bg-[hsl(25,95%,48%)] px-4 py-2.5 text-sm font-bold text-white sm:col-span-3 sm:justify-self-start"
          >
            {contactBusy ? t("services.loading") : t("services.safetyAddContact", { defaultValue: "Add contact" })}
          </button>
        </form>
        {contactMsg && <p className="mt-2 text-xs text-muted-foreground">{contactMsg}</p>}
      </section>

      <section className="grid gap-2 sm:grid-cols-2">
        <Link
          href="/settings/privacy"
          className="flex items-center gap-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3 shadow-sm"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-neutral-100">
            <UserMinus className="h-4 w-4" />
          </span>
          <span>
            <span className="block text-sm font-bold">
              {t("services.safetyBlockUser", { defaultValue: "Block a user" })}
            </span>
            <span className="block text-xs text-muted-foreground">
              {t("services.safetyBlockUserHint", { defaultValue: "Manage blocked accounts in Privacy settings." })}
            </span>
          </span>
        </Link>
        <Link
          href="/support"
          className="flex items-center gap-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3 shadow-sm"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[hsl(152,40%,94%)] text-[hsl(152,45%,35%)]">
            <LifeBuoy className="h-4 w-4" />
          </span>
          <span>
            <span className="block text-sm font-bold">
              {t("services.safetySupport", { defaultValue: "Contact support" })}
            </span>
            <span className="block text-xs text-muted-foreground">
              {user?.email ? `Signed in as ${user.email}` : t("services.safetySupportHint", { defaultValue: "Help desk & tickets" })}
            </span>
          </span>
        </Link>
        <a
          href="tel:911"
          className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-3 sm:col-span-2"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-600 text-white">
            <Phone className="h-4 w-4" />
          </span>
          <span>
            <span className="block text-sm font-bold text-red-950">
              {t("services.safetyCallEmergency", { defaultValue: "Call local emergency services" })}
            </span>
            <span className="block text-xs text-red-900/80">
              {t("services.safetyCallEmergencyHint", {
                defaultValue: "Use your local emergency number when you need immediate help.",
              })}
            </span>
          </span>
        </a>
      </section>

      {loadError && (
        <p className="text-xs text-muted-foreground">{loadError}</p>
      )}
    </div>
  );
}
