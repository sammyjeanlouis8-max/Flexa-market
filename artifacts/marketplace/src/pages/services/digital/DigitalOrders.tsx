import { DigitalInvoice } from "./DigitalInvoice";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";

type OrderRow = {
  id: number;
  status: string;
  amount_cents?: number;
  commission_cents?: number | null;
  seller_net_cents?: number | null;
  listing_status?: string;
  invoice_conversation_id?: number | null;
  invoice_expires_at?: string | null;
  currency?: string;
  listing_title?: string;
  requirements?: string | null;
  seller_id?: number;
  buyer_id?: number;
};

type FileRow = {
  id: number;
  fileName?: string;
  file_name?: string;
  downloadUrl?: string | null;
  kind?: string;
};

function authHeaders(token: string): HeadersInit {
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}

export default function DigitalOrders() {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const params = useParams<{ id?: string }>();
  const orderId = params.id ? Number(params.id) : null;
  const [role, setRole] = useState<"buyer" | "seller">("buyer");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [order, setOrder] = useState<OrderRow | null>(null);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [deliveryUrls, setDeliveryUrls] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/services/digital/orders?role=${role}`, {
        headers: authHeaders(token),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setOrders(Array.isArray(data.orders) ? data.orders : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [token, role]);

  const loadDetail = useCallback(async () => {
    if (!token || !orderId) return;
    setLoading(true);
    try {
      const [oRes, fRes] = await Promise.all([
        fetch(`/api/services/digital/orders/${orderId}`, { headers: authHeaders(token) }),
        fetch(`/api/services/digital/orders/${orderId}/files`, { headers: authHeaders(token) }),
      ]);
      const oData = await oRes.json();
      const fData = await fRes.json();
      if (!oRes.ok) throw new Error(oData.error || "Order not found");
      setOrder(oData.order);
      setFiles(Array.isArray(fData.files) ? fData.files : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [token, orderId]);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    if (orderId) void loadDetail();
    else void loadList();
  }, [token, orderId, loadDetail, loadList]);

  async function deliver() {
    if (!token || !orderId || !deliveryUrls[0]) return;
    setBusy(true);
    setError(null);
    try {
      for (const url of deliveryUrls) {
        const name = url.split("/").pop() || "delivery.bin";
        const res = await fetch(`/api/services/digital/orders/${orderId}/files`, {
          method: "POST",
          headers: authHeaders(token),
          body: JSON.stringify({
            objectPath: url,
            fileName: name.slice(0, 120),
            mimeType: "application/octet-stream",
            kind: "delivery",
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Upload failed");
      }
      const patch = await fetch(`/api/services/digital/orders/${orderId}`, {
        method: "PATCH",
        headers: authHeaders(token),
        body: JSON.stringify({ status: "delivered" }),
      });
      if (!patch.ok) {
        const data = await patch.json().catch(() => ({}));
        throw new Error(data.error || "Could not mark delivered");
      }
      setDeliveryUrls([]);
      await loadDetail();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function markCompleted() {
    if (!token || !orderId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/services/digital/orders/${orderId}`, {
        method: "PATCH",
        headers: authHeaders(token),
        body: JSON.stringify({ status: "completed" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed");
      }
      await loadDetail();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center text-sm text-muted-foreground">
        {t("services.authRequired")}
        <Link href="/auth/login" className="mt-3 block font-bold text-[hsl(152,45%,36%)]">
          Login
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (orderId && order) {
    const isSeller = Number(order.seller_id) === Number(user?.id);
    const amount = Number(order.amount_cents || 0) / 100;
    return (
      <div className="mx-auto max-w-lg space-y-4 px-4 py-6" data-testid="digital-order-detail">
        <Link href="/services/digital/orders" className="text-sm text-muted-foreground">
          ← {t("services.myDigitalOrders", { defaultValue: "My digital orders" })}
        </Link>
        <h1 className="text-xl font-black">{order.listing_title || `Order #${order.id}`}</h1>
        <p className="text-sm text-muted-foreground">
          #{order.id} · {order.status} · {amount.toFixed(2)} {order.currency || "USD"}
        </p>
        {isSeller && order.status !== "cancelled" && order.commission_cents != null && order.seller_net_cents != null && (
          <div className="space-y-1 rounded-xl border p-4 text-sm">
            <p>Flexa (15 %) · {(order.commission_cents / 100).toFixed(2)} {order.currency}</p>
            <strong>Net · {(order.seller_net_cents / 100).toFixed(2)} {order.currency}</strong>
          </div>
        )}
        {order.invoice_conversation_id ? (
          <Link className="block text-sm font-semibold text-emerald-700" href={`/messages/${order.invoice_conversation_id}`}>
            FS-{order.id} · {order.invoice_expires_at && new Date(order.invoice_expires_at).toLocaleString()} ↗
          </Link>
        ) : isSeller && order.listing_status === "published" && amount > 0 &&
          ["in_progress","revision_requested","delivered","completed"].includes(order.status) ?
          <DigitalInvoice order={order} /> : null}
        {order.requirements ? (
          <p className="rounded-xl border border-border bg-card p-3 text-sm whitespace-pre-wrap">
            {order.requirements}
          </p>
        ) : null}
        {error ? <p className="text-sm font-semibold text-[hsl(0,55%,40%)]">{error}</p> : null}

        <section className="space-y-2">
          <h2 className="text-sm font-bold">{t("services.deliverables", { defaultValue: "Deliverables" })}</h2>
          {files.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("services.noFilesYet", { defaultValue: "No files yet." })}
            </p>
          ) : (
            <ul className="space-y-2">
              {files.map((f) => (
                <li key={f.id} className="rounded-xl border border-border bg-white px-3 py-2 text-sm">
                  <span className="font-semibold">{f.fileName || f.file_name}</span>
                  {f.downloadUrl ? (
                    <a
                      href={f.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-2 font-bold text-[hsl(152,45%,36%)]"
                      data-testid={`digital-file-${f.id}`}
                    >
                      {t("services.openFile", { defaultValue: "Open" })}
                    </a>
                  ) : (
                    <span className="ml-2 text-xs text-muted-foreground">No download URL</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {isSeller && ["confirmed","in_progress","revision_requested","pending_payment"].includes(order.status) ? (
          <div className="space-y-2 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3">
            <p className="text-sm font-bold">{t("services.deliverWork", { defaultValue: "Deliver work" })}</p>
            <WasabiPhotoField
              value={deliveryUrls}
              onChange={setDeliveryUrls}
              max={3}
              label={t("services.deliveryFiles", { defaultValue: "Upload delivery files" })}
              primaryClassName="bg-[hsl(152,45%,38%)] text-white"
              outlineClassName="border border-[hsl(152,20%,88%)] bg-white"
            />
            <button
              type="button"
              disabled={busy || !deliveryUrls.length}
              onClick={() => void deliver()}
              className="rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              data-testid="digital-deliver"
            >
              {t("services.markDelivered", { defaultValue: "Deliver & mark delivered" })}
            </button>
          </div>
        ) : null}

        {!isSeller && order.status === "delivered" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void markCompleted()}
            className="w-full rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
          >
            {t("services.confirmReceived", { defaultValue: "Confirm received" })}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 py-6" data-testid="digital-orders-list">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-black">
          {t("services.myDigitalOrders", { defaultValue: "My digital orders" })}
        </h1>
        <Link href="/services" className="text-xs font-bold text-[hsl(152,45%,36%)]">
          ← Services
        </Link>
      </div>
      <div className="flex gap-2">
        {(["buyer", "seller"] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(r)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
              role === r ? "bg-[hsl(152,45%,38%)] text-white" : "border border-border bg-white"
            }`}
          >
            {r === "buyer"
              ? t("services.asBuyer", { defaultValue: "Buying" })
              : t("services.asSeller", { defaultValue: "Selling" })}
          </button>
        ))}
      </div>
      {error ? <p className="text-sm text-[hsl(0,55%,40%)]">{error}</p> : null}
      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("services.noDigitalOrders", { defaultValue: "No orders yet." })}
        </p>
      ) : (
        <ul className="space-y-2">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/services/digital/orders/${o.id}`}
                className="block rounded-xl border border-border bg-white px-3 py-3"
              >
                <p className="text-sm font-bold">{o.listing_title || `Order #${o.id}`}</p>
                <p className="text-xs text-muted-foreground">
                  #{o.id} · {o.status} · {((Number(o.amount_cents) || 0) / 100).toFixed(2)}{" "}
                  {o.currency || "USD"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
