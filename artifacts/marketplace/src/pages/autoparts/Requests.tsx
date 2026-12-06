import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  acceptAutopartsOffer,
  declineAutopartsOffer,
  fetchAutopartsRequestOffers,
  fetchAutopartsRequests,
  formatAutopartsPrice,
  type AutopartsPartOffer,
  type AutopartsPartRequest,
} from "@/lib/autopartsApi";

export default function AutopartsRequestsPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [rows, setRows] = useState<AutopartsPartRequest[]>([]);
  const [offersByRequest, setOffersByRequest] = useState<Record<number, AutopartsPartOffer[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAutopartsRequests()
      .then(async (data) => {
        if (cancelled) return;
        setRows(data);
        setError(null);
        const map: Record<number, AutopartsPartOffer[]> = {};
        await Promise.all(
          data.slice(0, 20).map(async (req) => {
            try {
              const res = await fetchAutopartsRequestOffers(req.id);
              map[req.id] = res.offers || [];
            } catch {
              map[req.id] = [];
            }
          }),
        );
        if (!cancelled) setOffersByRequest(map);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setRows([]);
          setError(e.message || "Error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onAccept(offer: AutopartsPartOffer) {
    setBusy(`a-${offer.id}`);
    try {
      const res = await acceptAutopartsOffer(offer.id, { fulfillmentMode: "pickup" });
      setLocation(`/autoparts/orders/${res.order.id}?pay=1`);
    } catch (e: any) {
      setError(e?.message || "Accept failed");
    } finally {
      setBusy(null);
    }
  }

  async function onDecline(offer: AutopartsPartOffer) {
    setBusy(`d-${offer.id}`);
    try {
      await declineAutopartsOffer(offer.id);
      setOffersByRequest((prev) => ({
        ...prev,
        [offer.requestId]: (prev[offer.requestId] || []).map((o) =>
          o.id === offer.id ? { ...o, status: "declined" } : o,
        ),
      }));
    } catch (e: any) {
      setError(e?.message || "Decline failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.myRequests", { defaultValue: "Mes demandes" })}
        actions={
          <Link
            href="/autoparts/request"
            className="rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[hsl(152,45%,28%)]"
          >
            + {t("autoparts.requestPart", { defaultValue: "Demande" })}
          </Link>
        }
      >
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error && rows.length === 0 ? (
          <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error} />
        ) : rows.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.emptyRequestsTitle", { defaultValue: "Aucune demande" })}
            body={t("autoparts.emptyRequestsBody", {
              defaultValue: "Créez une demande de pièce pour recevoir des offres.",
            })}
            action={
              <Link
                href="/autoparts/request"
                className="rounded-full bg-[hsl(152,45%,32%)] px-4 py-2 text-xs font-bold text-white"
              >
                {t("autoparts.requestPart", { defaultValue: "Demande de pièce" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            {rows.map((row) => {
              const offers = offersByRequest[row.id] || [];
              return (
                <article key={row.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3">
                  <p className="text-sm font-bold">{row.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {[row.vehicleMake, row.vehicleModel, row.vehicleYear].filter(Boolean).join(" ") || "—"}
                    {row.oemNumber ? ` · OEM ${row.oemNumber}` : ""}
                  </p>
                  <p className="mt-2 text-[11px] font-bold uppercase text-[hsl(152,45%,32%)]">
                    {row.status}
                    {offers.length ? ` · ${offers.length} offers` : ""}
                  </p>
                  {offers.length > 0 ? (
                    <ul className="mt-3 space-y-2 border-t border-[hsl(152,20%,92%)] pt-2">
                      {offers.map((offer) => (
                        <li key={offer.id} className="rounded-lg bg-[hsl(152,30%,97%)] p-2">
                          <p className="text-xs text-muted-foreground">{offer.message || "—"}</p>
                          <p className="mt-1 text-sm font-bold">
                            {offer.priceMinor != null
                              ? formatAutopartsPrice(offer.priceMinor / 100, offer.currency)
                              : "—"}
                            <span className="ml-2 text-[10px] uppercase text-[hsl(152,45%,32%)]">
                              {offer.status}
                            </span>
                          </p>
                          {offer.status === "pending" ? (
                            <div className="mt-2 flex gap-2">
                              <button
                                type="button"
                                disabled={busy != null}
                                onClick={() => void onAccept(offer)}
                                className="rounded-full bg-[hsl(152,45%,32%)] px-3 py-1 text-[11px] font-bold text-white disabled:opacity-60"
                              >
                                {t("autoparts.acceptOffer", { defaultValue: "Accept & pay" })}
                              </button>
                              <button
                                type="button"
                                disabled={busy != null}
                                onClick={() => void onDecline(offer)}
                                className="rounded-full border border-[hsl(152,20%,80%)] px-3 py-1 text-[11px] font-bold disabled:opacity-60"
                              >
                                {t("autoparts.declineOffer", { defaultValue: "Decline" })}
                              </button>
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
