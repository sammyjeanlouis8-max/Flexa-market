import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Calendar,
  ExternalLink,
  Settings,
  Sparkles,
  UserRound,
  Users,
} from "lucide-react";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fetchServicesCenterOverview,
  fetchMyServicesBusinesses,
  formatServicesPrice,
  type ServicesBusiness,
  type ServicesCenterOverview,
} from "@/lib/servicesApi";
import { cn } from "@/lib/utils";
import { CenterNav } from "./CenterNav";

const FOREST = "#146C43";

export default function ServicesCenterDashboard() {
  const { businessId } = useParams<{ businessId?: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell title="Services Center">
        {businessId ? <Overview id={Number(businessId)} /> : <Picker />}
      </ServicesShell>
    </ServicesPageGate>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-28 w-full rounded-2xl" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-16 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function Picker() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchMyServicesBusinesses()
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <DashboardSkeleton />;
  if (rows.length === 0) {
    return (
      <ServicesEmpty
        title={t("services.emptyTitle")}
        body={t("services.onboardingSubtitle")}
        action={
          <Link
            href="/services/onboarding"
            className="inline-flex h-11 items-center justify-center rounded-xl bg-[#105D33] px-5 text-sm font-bold text-white shadow-sm hover:bg-[#0d4c29]"
          >
            {t("services.registerBusiness")}
          </Link>
        }
      />
    );
  }
  if (rows.length === 1) {
    window.location.replace(`/services/center/${rows[0].id}`);
    return null;
  }
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-[hsl(152,65%,18%)]">
        {t("services.pickBusiness", { defaultValue: "Select a business" })}
      </p>
      {rows.map((b) => (
        <Link
          key={b.id}
          href={`/services/center/${b.id}`}
          className="flex items-center justify-between gap-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white px-4 py-3 shadow-sm transition-shadow hover:shadow-md"
        >
          <div className="min-w-0">
            <p className="truncate font-bold text-sm">{b.name}</p>
            <p className="text-xs text-muted-foreground">{b.status}</p>
          </div>
          <ExternalLink className="h-4 w-4 shrink-0 text-[#146C43]" />
        </Link>
      ))}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 shadow-sm">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-black text-[hsl(152,65%,18%)]">{value}</p>
    </div>
  );
}

function QuickAction({
  href,
  icon: Icon,
  label,
}: {
  href: string;
  icon: typeof Calendar;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 shadow-sm transition-colors hover:bg-[#ECFDF5]/60"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#146C43]">
        <Icon className="h-5 w-5" />
      </span>
      <span className="text-sm font-bold text-[hsl(152,65%,18%)]">{label}</span>
    </Link>
  );
}

function Overview({ id }: { id: number }) {
  const { t } = useTranslation();
  const [data, setData] = useState<ServicesCenterOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchServicesCenterOverview(id)
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError(false);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div>
        <CenterNav businessId={id} />
        <DashboardSkeleton />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div>
        <CenterNav businessId={id} />
        <ServicesEmpty title={t("services.loadError")} body="" />
      </div>
    );
  }

  const { business, stats } = data;
  const headline = [
    { label: t("services.todayBookings"), value: String(stats.todayBookings) },
    { label: t("services.pendingConfirmation"), value: String(stats.pendingConfirmation) },
    { label: t("services.completedAllTime"), value: String(stats.completedAllTime) },
    {
      label: t("services.revenue"),
      value: formatServicesPrice(stats.revenue, business.currency),
    },
  ];

  const insights = [
    { label: t("services.services"), value: String(stats.activeServices) },
    { label: t("services.professionals"), value: String(stats.activeProfessionals) },
    { label: t("services.profileViews"), value: String(stats.profileViews) },
    {
      label: t("services.reviews"),
      value: stats.ratingCount ? `${stats.avgRating.toFixed(1)} (${stats.ratingCount})` : "—",
    },
  ];

  const base = `/services/center/${id}`;

  return (
    <div className="space-y-4">
      <CenterNav businessId={id} />

      <div
        className="rounded-2xl border border-[hsl(152,30%,82%)] bg-gradient-to-br from-[#ECFDF5] to-white p-4 shadow-sm"
        style={{ borderColor: `${FOREST}22` }}
      >
        <p className="text-[10px] font-bold uppercase tracking-wider text-[#146C43]">
          {t("services.yourBusiness", { defaultValue: "Your business" })}
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-[hsl(152,65%,18%)]">{business.name}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{business.status}</p>
        <Link
          href={`/services/${id}`}
          className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#146C43]/25 bg-white px-3 text-xs font-bold text-[#105D33] shadow-sm hover:bg-[#ECFDF5]"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          {t("services.publicProfile", { defaultValue: "Public profile" })}
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {headline.map((c) => (
          <StatCard key={c.label} label={c.label} value={c.value} />
        ))}
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          {t("services.quickActions", { defaultValue: "Quick actions" })}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <QuickAction
            href={`${base}/calendar`}
            icon={Calendar}
            label={t(`services.centerCalendar`, { defaultValue: "Calendar" })}
          />
          <QuickAction
            href={`${base}/services`}
            icon={Sparkles}
            label={t(`services.centerServices`, { defaultValue: "Services" })}
          />
          <QuickAction
            href={`${base}/staff`}
            icon={Users}
            label={t(`services.centerStaff`, { defaultValue: "Staff" })}
          />
          <QuickAction
            href={`${base}/settings`}
            icon={Settings}
            label={t(`services.centerSettings`, { defaultValue: "Settings" })}
          />
        </div>
      </div>

      <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3 shadow-sm">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          <UserRound className="h-3.5 w-3.5 text-[#146C43]" />
          {t("services.insights", { defaultValue: "Insights" })}
        </p>
        <ul className="divide-y divide-[hsl(152,20%,92%)]">
          {insights.map((row) => (
            <li
              key={row.label}
              className={cn("flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0")}
            >
              <span className="text-sm text-muted-foreground">{row.label}</span>
              <span className="text-sm font-bold text-[hsl(152,65%,18%)]">{row.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}