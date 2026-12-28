import { useCallback, useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/contexts/auth";
import { fetchWholesaleInquiry, formatMoney, patchWholesaleInquiry } from "@/lib/wholesaleApi";

type Inquiry = {
  id: number;
  buyerId: number;
  sellerId: number;
  productId: number | null;
  qty: number;
  message: string;
  status: string;
  quotedUnitPrice: number | null;
  conversationId: number | null;
  createdAt: string;
  product: {
    id: number;
    title: string;
    country: string | null;
    unitPrice: number;
    currency: string;
    images: string[];
  } | null;
};

export default function WholesaleInquiryDetail() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [, params] = useRoute("/wholesale/inquiries/:id");
  const id = Number(params?.id);
  const [inquiry, setInquiry] = useState<Inquiry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState("");

  const load = useCallback(() => {
    if (!Number.isFinite(id) || id <= 0) {
      setLoading(false);
      setError("Invalid inquiry");
      return Promise.resolve();
    }
    setLoading(true);
    return fetchWholesaleInquiry(id)
      .then((row) => {
        setInquiry(row as Inquiry);
        setError(null);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const isSeller = !!user?.id && inquiry?.sellerId === user.id;
  const isBuyer = !!user?.id && inquiry?.buyerId === user.id;

  const updateStatus = async (status: string, quotedUnitPrice?: number | null) => {
    setBusy(true);
    setError(null);
    try {
      await patchWholesaleInquiry(id, { status, quotedUnitPrice });
      await load();
    } catch (err: any) {
      setError(err?.message || "Update failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.inquiryTitle", { defaultValue: "Inquiry" })}
        subtitle={t("wholesale.inquirySubtitle", { defaultValue: "Chat-only wholesale negotiation" })}
      >
        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {loading ? (
          <div className="h-40 animate-pulse rounded-2xl bg-muted/70" />
        ) : !inquiry ? (
          <WholesaleEmpty title="Not found" body="This inquiry is unavailable." />
        ) : (
          <div className="space-y-4" data-testid="wholesale-inquiry-detail">
            <div className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                #{inquiry.id} · {inquiry.status}
              </p>
              <p className="mt-2 text-base font-bold">
                {inquiry.product?.title || "Wholesale product"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Qty {inquiry.qty}
                {inquiry.product
                  ? ` · List ${formatMoney(inquiry.product.unitPrice, inquiry.product.currency)}`
                  : ""}
              </p>
              {inquiry.message ? <p className="mt-3 text-sm">{inquiry.message}</p> : null}
              <p className="mt-2 text-xs text-muted-foreground">
                {new Date(inquiry.createdAt).toLocaleString()}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {inquiry.conversationId ? (
                <Link
                  href={`/messages/${inquiry.conversationId}`}
                  className="rounded-xl bg-[hsl(152,55%,28%)] px-4 py-2.5 text-sm font-bold text-white"
                  data-testid="wholesale-inquiry-open-chat"
                >
                  Open chat
                </Link>
              ) : null}
              {inquiry.productId ? (
                <Link
                  href={`/wholesale/products/${inquiry.productId}`}
                  className="rounded-xl border border-border px-4 py-2.5 text-sm font-bold"
                >
                  Product
                </Link>
              ) : null}
            </div>

            {isSeller ? (
              <div className="rounded-2xl border border-border/70 p-4">
                <p className="text-xs font-bold uppercase text-muted-foreground">Seller actions</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={quote}
                    onChange={(e) => setQuote(e.target.value)}
                    placeholder="Quoted package price"
                    className="h-10 w-40 rounded-xl border border-border px-3 text-sm"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void updateStatus("quoted", quote.trim() ? Number(quote) : null)
                    }
                    className="rounded-xl bg-[hsl(152,55%,28%)] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Mark quoted
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void updateStatus("closed")}
                    className="rounded-xl border border-border px-3 py-2 text-xs font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : null}

            {isBuyer ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void updateStatus("accepted")}
                  className="rounded-xl bg-[hsl(152,55%,28%)] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  Accept
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void updateStatus("closed")}
                  className="rounded-xl border border-border px-3 py-2 text-xs font-bold"
                >
                  Close
                </button>
              </div>
            ) : null}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
