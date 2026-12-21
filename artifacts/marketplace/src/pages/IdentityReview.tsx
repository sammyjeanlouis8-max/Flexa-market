import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { identityCopy } from "../../../../lib/identityCopy";

const labels: Record<string, string[]> = {
  submitted: ["Submitted", "Dat soumisyon", "Date de dépôt", "Fecha de envío"],
  module: ["Module", "Modil", "Module", "Módulo"],
  manual: [
    "Manual review",
    "Revizyon manyèl",
    "Examen manuel",
    "Revisión manual",
  ],
  reviewed: ["Reviewed", "Revize", "Examiné", "Revisado"],
  delivery: [
    "Personal delivery",
    "Livrezon pèsonèl",
    "Livraison personnelle",
    "Entrega personal",
  ],
  suspended: ["Suspended", "Sispann", "Suspendue", "Suspendida"],
  unavailable: [
    "No eligible identity",
    "Pa gen idantite valab",
    "Aucune identité valide",
    "Sin identidad válida",
  ],
  access: [
    "Administrator access required",
    "Aksè administratè obligatwa",
    "Accès administrateur requis",
    "Se requiere acceso de administrador",
  ],
  error: [
    "Review unavailable. Check access and MFA.",
    "Revizyon pa disponib. Tcheke aksè ak MFA.",
    "Examen indisponible. Vérifiez les droits et la MFA.",
    "Revisión no disponible. Compruebe el acceso y MFA.",
  ],
  retry: ["Retry", "Eseye ankò", "Réessayer", "Reintentar"],
  loading: ["Loading…", "Ap chaje…", "Chargement…", "Cargando…"],
  evidence: [
    "Private evidence",
    "Prèv prive",
    "Justificatif privé",
    "Prueba privada",
  ],
  title: [
    "Identity verification",
    "Verifikasyon idantite",
    "Vérification d’identité",
    "Verificación de identidad",
  ],
  count: [
    "Accounts with submissions",
    "Kont ki soumèt demann",
    "Comptes avec demande",
    "Cuentas con solicitudes",
  ],
  assigned: [
    "Assigned personal couriers",
    "Moun k ap livre pèsonèlman",
    "Livreurs personnels affectés",
    "Repartidores asignados",
  ],
  search: [
    "Name, email or ID",
    "Non, imèl oswa ID",
    "Nom, e-mail ou ID",
    "Nombre, correo o ID",
  ],
  all: ["All accounts", "Tout kont", "Tous les comptes", "Todas las cuentas"],
  country: ["Country", "Peyi", "Pays", "País"],
  newest: ["Newest first", "Pi resan anvan", "Plus récents", "Más recientes"],
  oldest: ["Oldest first", "Pi ansyen anvan", "Plus anciens", "Más antiguos"],
  empty: [
    "No matching applications",
    "Pa gen demann pou filtè sa yo",
    "Aucune demande correspondante",
    "No hay solicitudes coincidentes",
  ],
  prev: ["Previous", "Anvan", "Précédent", "Anterior"],
  next: ["Next", "Apre", "Suivant", "Siguiente"],
  approve: ["Approve", "Apwouve", "Approuver", "Aprobar"],
  request: [
    "Request information",
    "Mande enfòmasyon",
    "Demander des informations",
    "Solicitar información",
  ],
  reject: ["Reject", "Refize", "Refuser", "Rechazar"],
  revoke: ["Revoke", "Revoke", "Révoquer", "Revocar"],
  suspend: [
    "Suspend delivery",
    "Sispann livrezon",
    "Suspendre les livraisons",
    "Suspender entregas",
  ],
  restore: [
    "Restore delivery",
    "Retabli livrezon",
    "Rétablir les livraisons",
    "Restablecer entregas",
  ],
  view: [
    "View evidence · audited",
    "Gade prèv · aksè anrejistre",
    "Voir les pièces · accès enregistré",
    "Ver pruebas · acceso registrado",
  ],
  reason: [
    "Reason visible to user",
    "Rezon itilizatè a ap wè",
    "Motif visible par l’utilisateur",
    "Motivo visible para el usuario",
  ],
  expiry: [
    "Document expiry",
    "Dat ekspirasyon",
    "Expiration du document",
    "Caducidad del documento",
  ],
  audit: [
    "Audit history",
    "Istwa odit",
    "Journal d’audit",
    "Historial de auditoría",
  ],
  close: ["Close", "Fèmen", "Fermer", "Cerrar"],
};
function useLabels() {
  const { i18n } = useTranslation();
  const lang = i18n.language.split("-")[0],
    i = Math.max(0, ["en", "ht", "fr", "es"].indexOf(lang));
  const status: Record<string, string> = {
    pending: "PENDING_REVIEW",
    approved: "VERIFIED",
    not_submitted: "NOT_VERIFIED",
  };
  return (k: string) =>
    labels[k]?.[i] ?? identityCopy(lang)(status[k] ?? k.toUpperCase());
}

import { ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Row = {
  id: number;
  name: string;
  email: string;
  country: string;
  role: string;
  kyc_status: string;
  kyc_submitted_at: string;
  kyc_reviewed_at: string;
  kyc_document_type: string;
  kyc_provider_result: string;
  kyc_decision_mode: string;
  personal_delivery_suspended: boolean;
  hosted: boolean;
};
type Results = {
  summary: { submitted: number; assigned: number };
  applications: Row[];
  totals: { state: string; total: number }[];
  documentsVisible: boolean;
  more: boolean;
};
type History = {
  history: {
    id: string;
    occurred_at: string;
    actor: number;
    event: string;
    reason: string;
  }[];
  identity: { source: string; ok: boolean };
};
const states = [
  "pending",
  "approved",
  "rejected",
  "expired",
  "revoked",
  "additional_information_required",
  "in_progress",
  "not_submitted",
];
async function request(
  path: string,
  signal?: AbortSignal,
  mfa = "",
  body?: object,
) {
  const r = await fetch("/api/admin/kyc" + path, {
    signal,
    cache: "no-store",
    method: body ? "PATCH" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + localStorage.getItem("flexamarket_token"),
      "x-admin-mfa-code": mfa,
    },
    body: JSON.stringify(body),
  });
  if (!r.ok)
    throw Error("Review unavailable. Check authorization, evidence and MFA.");
  return r.json();
}

function Review({
  row,
  close,
  reload,
}: {
  row: Row;
  close: () => void;
  reload: () => void;
}) {
  const label = useLabels();
  const [history, set] = useState<History>(),
    [images, show] = useState<string[]>([]),
    [mfa, code] = useState(""),
    [reason, explain] = useState(""),
    [expiresAt, expiry] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    request("/" + row.id + "/history", c.signal)
      .then(set)
      .catch(() => {
        if (!c.signal.aborted) fail("error");
      });
    return () => c.abort();
  }, [row.id]);
  useEffect(() => {
    if (!images.length) return;
    const id = setTimeout(() => show([]), 90000);
    return () => clearTimeout(id);
  }, [images]);
  async function act(decision: string) {
    wait(true);
    fail("");
    code("");
    try {
      if (decision === "documents") {
        const data = await request("/" + row.id + "/documents", undefined, mfa);
        show([data.documentUrl, data.backUrl, data.selfieUrl].filter(Boolean));
      } else {
        await request("/" + row.id + "/decide", undefined, mfa, {
          decision,
          rejectionReason: reason,
          submittedAt: row.kyc_submitted_at,
          expiresAt,
        });
        reload();
      }
    } catch {
      fail("error");
    } finally {
      wait(false);
    }
  }
  return (
    <aside className="space-y-3 rounded-xl border bg-card p-4">
      <Button variant="outline" onClick={close}>
        {label("close")}
      </Button>
      <h3 className="font-bold">
        {row.name} · #{row.id}
      </h3>
      <p>
        {row.role} · {row.country} · {label(row.kyc_status)}
      </p>
      <p>
        {row.kyc_document_type} · {row.kyc_provider_result || label("manual")} ·{" "}
        {row.kyc_decision_mode}
      </p>
      <p>
        {label("reviewed")}{" "}
        {row.kyc_reviewed_at
          ? new Date(row.kyc_reviewed_at).toLocaleString()
          : "—"}
      </p>
      <p>
        {label("delivery")} ·{" "}
        {row.personal_delivery_suspended
          ? label("suspended")
          : history?.identity.ok
            ? history.identity.source
            : label("unavailable")}
      </p>
      {error && <p role="alert">{label(error)}</p>}
      <Input
        type="password"
        autoComplete="one-time-code"
        maxLength={64}
        aria-label="Administrator MFA"
        value={mfa}
        onChange={(e) => code(e.target.value)}
        placeholder="Administrator MFA"
      />
      {row.kyc_status === "pending" && !row.hosted && (
        <Button disabled={!mfa || busy} onClick={() => act("documents")}>
          {label("view")}
        </Button>
      )}
      {images.map((url, i) => (
        <img
          key={url}
          alt={label("evidence") + " " + (i + 1)}
          className="max-h-80 w-full object-contain"
          src={url}
          referrerPolicy="no-referrer"
        />
      ))}
      <Input
        value={reason}
        maxLength={500}
        onChange={(e) => explain(e.target.value)}
        placeholder={label("reason")}
      />
      {row.kyc_status === "pending" && (
        <label htmlFor="identity-expiry">
          {label("expiry")}
          <Input
            id="identity-expiry"
            type="date"
            value={expiresAt}
            onChange={(e) => expiry(e.target.value)}
          />
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        {[
          ...(row.kyc_status === "pending"
            ? ["approve", "reject", "request"]
            : []),
          row.personal_delivery_suspended ? "restore" : "suspend",
          "revoke",
        ].map((a) => (
          <Button
            key={a}
            disabled={
              busy ||
              !mfa ||
              !reason.trim() ||
              (a === "approve" && (!expiresAt || !images.length))
            }
            variant={a === "approve" ? "default" : "outline"}
            onClick={() => act(a)}
          >
            {label(a)}
          </Button>
        ))}
      </div>
      <h4 className="font-bold">{label("audit")}</h4>
      {history?.history.map((h) => (
        <p key={h.id} className="text-sm">
          {new Date(h.occurred_at).toLocaleString()} · {h.event} ·{" "}
          {h.actor ?? "Provider"} {h.reason}
        </p>
      ))}
    </aside>
  );
}

export default function IdentityReview() {
  const label = useLabels();
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (
    !user ||
    (!user.isSuperAdmin &&
      !user.isAdmin &&
      !["superadmin", "admin"].includes(user.role))
  )
    return <p role="alert">{label("access")}</p>;
  return (
    <div className="mx-auto max-w-7xl p-5">
      <Queue key={user.id} />
    </div>
  );
}
function Queue() {
  const label = useLabels();
  const [filters, change] = useState({
      status: "pending",
      module: "",
      q: "",
      country: "",
      date: "",
      sort: "desc",
    }),
    [page, go] = useState(1),
    [data, set] = useState<Results>(),
    [active, select] = useState<Row>(),
    [error, fail] = useState(false),
    [version, refresh] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    select(undefined);
    set(undefined);
    fail(false);
    const timer = setTimeout(
      () =>
        request(
          "?" + new URLSearchParams({ ...filters, page: String(page) }),
          c.signal,
        )
          .then(set)
          .catch(() => {
            if (!c.signal.aborted) fail(true);
          }),
      250,
    );
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [filters, page, version]);
  function update(key: string, value: string) {
    change({ ...filters, [key]: value });
    go(1);
  }
  const reload = () => refresh((v) => v + 1);
  return (
    <section className="space-y-4">
      <h2 className="flex items-center gap-2 text-xl font-bold">
        <ShieldCheck className="text-green-700" />
        {label("title")}
      </h2>
      {data && (
        <div className="flex flex-wrap gap-6">
          <p>
            {label("count")} <strong>{data.summary.submitted}</strong>
          </p>
          <p>
            {label("assigned")} <strong>{data.summary.assigned}</strong>
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {data &&
          states.slice(0, 5).map((state) => (
            <button
              type="button"
              key={state}
              aria-pressed={state === filters.status}
              className={
                "rounded-xl border p-4 text-left text-sm aria-pressed:ring-2 aria-pressed:ring-emerald-700 " +
                (state === "pending"
                  ? "bg-amber-500/10"
                  : state === "approved"
                    ? "bg-emerald-500/10"
                    : state === "rejected"
                      ? "bg-red-500/10"
                      : "bg-muted")
              }
              onClick={() => update("status", state)}
            >
              {label(state)}
              <strong className="block text-2xl">
                {data.totals.find((t) => t.state === state)?.total ?? 0}
              </strong>
            </button>
          ))}
      </div>
      <div className="grid gap-2 md:grid-cols-6">
        <Input
          placeholder={label("search")}
          onChange={(e) => update("q", e.target.value)}
        />
        <select
          aria-label={label("module")}
          className="rounded border bg-background"
          onChange={(e) => update("module", e.target.value)}
        >
          <option value="">{label("all")}</option>
          {[
            "market",
            "restaurant",
            "wholesale",
            "beauty",
            "services",
            "autoparts",
          ].map((m) => (
            <option key={m} value={m}>
              {
                {
                  market: "Flexa Market",
                  restaurant: "Flexa Restaurant",
                  wholesale: "Flexa Wholesale",
                  beauty: "Séduire Beauty",
                  services: "Flexa Services",
                  autoparts: "Flexa Auto Parts",
                }[m]
              }
            </option>
          ))}
        </select>
        <Input
          placeholder={label("country")}
          onChange={(e) => update("country", e.target.value)}
        />
        <Input
          aria-label={label("submitted")}
          type="date"
          onChange={(e) => update("date", e.target.value)}
        />
        <select
          className="rounded border bg-background"
          aria-label="Status"
          value={filters.status}
          onChange={(e) => update("status", e.target.value)}
        >
          {states.map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </select>
        <Button
          variant="outline"
          onClick={() =>
            update("sort", filters.sort === "asc" ? "desc" : "asc")
          }
        >
          {label(filters.sort === "asc" ? "oldest" : "newest")}
        </Button>
      </div>
      {error ? (
        <Button onClick={reload}>
          {label("error")} · {label("retry")}
        </Button>
      ) : !data ? (
        <p role="status">{label("loading")}</p>
      ) : !data.applications.length ? (
        <p>{label("empty")}</p>
      ) : null}
      <div className={active ? "grid gap-4 lg:grid-cols-2" : ""}>
        <div>
          {data?.applications.map((row) => (
            <button
              type="button"
              key={row.id}
              className="flex w-full flex-wrap justify-between gap-2 border-b p-4 text-left hover:bg-muted"
              onClick={() => data.documentsVisible && select(row)}
            >
              <span>
                <strong>
                  {row.name} · #{row.id}
                </strong>
                <br />
                {row.email} · {row.country}
              </span>
              <span>
                {label(row.kyc_status)}
                <br />
                {row.kyc_submitted_at &&
                  new Date(row.kyc_submitted_at).toLocaleString()}
              </span>
            </button>
          ))}
        </div>
        {active && data?.documentsVisible && (
          <Review
            key={active.id}
            row={active}
            close={() => select(undefined)}
            reload={reload}
          />
        )}
      </div>
      <div className="flex items-center gap-3">
        <Button disabled={page === 1} onClick={() => go(page - 1)}>
          {label("prev")}
        </Button>
        {page}
        <Button disabled={!data?.more} onClick={() => go(page + 1)}>
          {label("next")}
        </Button>
      </div>
    </section>
  );
}
