import { useEffect, useState } from "react";
import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";
import { fetchWholesaleAdminCountries } from "@/lib/wholesaleApi";

export default function WholesaleAdminCountries() {
  const [items, setItems] = useState<Array<{ title: string; meta: string; badge?: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchWholesaleAdminCountries()
      .then((rows) =>
        setItems(
          rows.map((r) => ({
            title: r.country,
            meta: `${r.warehouses} warehouses · ${r.verified} verified`,
            badge: r.verified > 0 ? "live" : undefined,
          })),
        ),
      )
      .catch((e) => setError(e?.message || "Failed"));
  }, []);

  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminCountries"
      subtitleKey="wholesale.adminCountriesSub"
      requireAuth
      requireAdmin
      items={items}
      emptyTitle="No country metrics yet"
      emptyBody={error || "Country availability is managed from live warehouse verification — not demo numbers."}
    />
  );
}
