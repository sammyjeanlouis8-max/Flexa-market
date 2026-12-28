import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { ServicesCard, ServicesCardSkeleton } from "@/components/services/ServicesCard";
import { fetchServicesFavorites, type ServicesBusiness } from "@/lib/servicesApi";

export default function ServicesFavorites() {
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell title="Favorites">
        <Body />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchServicesFavorites()
      .then((list) => {
        if (!cancelled) {
          setRows(list);
          setError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-3">
        <ServicesCardSkeleton />
        <ServicesCardSkeleton />
      </div>
    );
  }
  if (error) return <ServicesEmpty title={t("services.loadError")} body="" />;
  if (rows.length === 0) {
    return (
      <ServicesEmpty
        title={t("services.emptyFavoritesTitle")}
        body={t("services.emptyFavoritesBody")}
        action={
          <Link href="/services/discover" className="text-sm font-semibold text-[hsl(152,45%,40%)]">
            {t("services.discoverTitle")}
          </Link>
        }
      />
    );
  }
  return (
    <div className="space-y-3">
      {rows.map((b) => (
        <ServicesCard key={b.id} business={b} />
      ))}
    </div>
  );
}
