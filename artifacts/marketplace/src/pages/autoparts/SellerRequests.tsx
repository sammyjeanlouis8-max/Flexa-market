import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  createAutopartsOffer,
  fetchOpenAutopartsRequests,
  type AutopartsPartRequest,
} from "@/lib/autopartsApi";

export default function AutopartsSellerRequestsPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<AutopartsPartRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [listingId, setListingId] = useState("");
  const [sent, setSent] = useState<Record<number, boolean>>({});

  useEffect(() => {
    fetchOpenAutopartsRequests()
      .then((list) => {
        setRows(list);
        setError(null);
      })
      .catch((e: Error) => {
        setRows([]);
        setError(e.message || "Error");
      })
      .finally(() => setLoading(false));
  }, []);

  async function send(requestId: number) {
    const amount = Number(price);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a price for this offer.");
      return;
    }
    try {
      await createAutopartsOffer(requestId, {
        price: amount,
        message: message.trim() || undefined,
        listingId: listingId.trim() ? Number(listingId) : undefined,
      });
      setSent((prev) => ({ ...prev, [requestId]: true }));
      setOpenId(null);
      setPrice("");
      setMessage("");
      setListingId("");
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Could not send offer");
    }
  }

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell title={t("autoparts.partsRequests", { defaultValue: "Parts requests" })}>
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error && rows.length === 0 ? (
          <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error} />
        ) : rows.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.emptyOpenRequests", { defaultValue: "No open requests" })}
            body={t("autoparts.emptyOpenRequestsBody", { defaultValue: "Buyer part requests in your country appear here." })}
          />
        ) : (
          <div className="space-y-3">
            {rows.map((row) => (
              <div key={row.id} className="rounded-xl border bg-white p-3">
                <p className="text-sm font-bold">{row.title}</p>
                <p className="text-xs text-muted-foreground">
                  {[row.vehicleYear, row.vehicleMake, row.vehicleModel].filter(Boolean).join(" ")}
                </p>
                {sent[row.id] ? (
                  <p className="mt-2 text-xs font-bold text-[#287A55]">Offer sent</p>
                ) : (
                  <button type="button" className="mt-2 text-xs font-bold text-[#287A55]" onClick={() => setOpenId(openId === row.id ? null : row.id)}>
                    Send offer
                  </button>
                )}
                {openId === row.id ? (
                  <div className="mt-2 space-y-2">
                    <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price" className="w-full rounded-lg border px-3 py-2 text-sm" />
                    <input value={listingId} onChange={(e) => setListingId(e.target.value)} placeholder="Listing ID (optional)" className="w-full rounded-lg border px-3 py-2 text-sm" />
                    <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message" className="w-full rounded-lg border px-3 py-2 text-sm" />
                    <button type="button" className="rounded-lg bg-[#287A55] px-3 py-2 text-xs font-bold text-white" onClick={() => void send(row.id)}>
                      Submit offer
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
            {error ? <p className="text-sm font-semibold text-red-600">{error}</p> : null}
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
