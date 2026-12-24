import { Link, useSearch } from "wouter";
import { useAdminCountry } from "@/contexts/admin-country";
import { updateWholesaleProduct } from "@/lib/wholesaleApi";
import { catalogText } from "../../../../../lib/wholesale/catalog";
import { useAuth } from "@/contexts/auth";
import { isSuperAdminUser } from "@/lib/adminCountryAccess";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  deleteAllModuleCatalogItems,
  deleteModuleCatalogItem,
  fetchModuleCatalogItems,
  rejectAllModuleCatalogItems,
  rejectModuleCatalogItem,
  type ModuleCatalogItem,
  type ModulePublicationKey,
} from "@/lib/modulePublicationReviewApi";

type Props = {
  module: ModulePublicationKey;
  /** Optional label override for empty state / headings */
  itemLabel?: string;
};

/**
 * Shared Admin + Super Admin catalog models queue: list, reject, delete, bulk.
 */
export default function AdminModuleModelsPanel({ module, itemLabel = "models" }: Props) {
  const { t, i18n } = useTranslation();
  const copy = catalogText(i18n.language);
  const isSa = isSuperAdminUser(useAuth().user);
  const { effectiveCountry } = useAdminCountry();
  const search = useSearch();
  const scope = effectiveCountry || new URLSearchParams(search).get("country") || null;
  const requestRevision = useRef(0);
  const [items, setItems] = useState<ModuleCatalogItem[]>([]);
  const [filter, setFilter] = useState("under_review");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const requestKey = JSON.stringify([module, filter, scope]);
  const currentRequestKey = useRef(requestKey);
  currentRequestKey.current = requestKey;

  const load = useCallback(async () => {
    if (currentRequestKey.current !== requestKey) return;
    const revision = ++requestRevision.current;
    setLoading(true);
    setError(null);
    setItems([]);
    try {
      const rows = await fetchModuleCatalogItems(module, filter || undefined, scope);
      if (requestRevision.current === revision) { setItems(rows); setLoadedKey(requestKey); }
    } catch (e) {
      if (requestRevision.current === revision) { setError(e instanceof Error ? e.message : "Error"); setLoadedKey(requestKey); }
    } finally {
      if (requestRevision.current === revision) setLoading(false);
    }
  }, [module, filter, scope, requestKey]);

  useEffect(() => {
    void load();
    return () => { requestRevision.current += 1; };
  }, [load]);

  async function rejectOne(row: ModuleCatalogItem) {
    const reason = window.prompt("Rejection reason (required):")?.trim();
    if (!reason) return;
    setBusy(`reject-${row.entityTable}-${row.entityId}`);
    try {
      await rejectModuleCatalogItem(module, row.entityTable, row.entityId, reason, scope);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function deleteOne(row: ModuleCatalogItem) {
    if (!window.confirm(`Delete ${itemLabel} #${row.entityId}?`)) return;
    const reason = window.prompt("Delete reason (optional):")?.trim() || "Deleted by admin";
    setBusy(`delete-${row.entityTable}-${row.entityId}`);
    try {
      await deleteModuleCatalogItem(module, row.entityTable, row.entityId, reason, scope);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function rejectAll() {
    const reason = window.prompt(`Reject pending ${itemLabel} — reason (required):`)?.trim();
    if (!reason) return;
    if (!window.confirm(`Reject up to 500 pending per catalog — all countries — ${itemLabel} in ${module}?`)) return;
    setBusy("reject-all");
    try {
      const result = await rejectAllModuleCatalogItems(module, { reason, scope: "under_review" });
      window.alert(`Rejected ${result.rejected} of ${result.attempted}.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function deleteAll() {
    if (!window.confirm(`Archive up to 500 rejected ${itemLabel} per catalog across all countries in ${module}?`)) return;
    const reason = window.prompt("Reason for archiving rejected items (required)")?.trim();
    if (!reason) return;
    setBusy("delete-all");
    try {
      const result = await deleteAllModuleCatalogItems(module, { reason, scope: "rejected" });
      window.alert(`Deleted ${result.deleted} of ${result.attempted}.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3" data-testid={`admin-${module}-models`}>
      <div className="flex flex-wrap items-center gap-2">
        {scope && <span className="text-xs font-semibold text-muted-foreground">{scope}</span>}
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-border px-2 py-1.5 text-sm"
        >
          <option value="">All</option>
          <option value="under_review">Under review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        {isSa && !scope && (
          <>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void rejectAll()}
              className="rounded-lg border border-[hsl(0,40%,80%)] px-2.5 py-1.5 text-[11px] font-bold text-[hsl(0,50%,40%)]"
            >
              {t("admin.rejectPending", { defaultValue: "Reject pending" })}
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void deleteAll()}
              className="rounded-lg bg-[hsl(0,55%,42%)] px-2.5 py-1.5 text-[11px] font-bold text-white"
            >
              {t("admin.archiveRejected", { defaultValue: "Archive rejected" })}
            </button>
          </>
        )}
      </div>

      {error ? <p className="text-sm font-semibold text-[hsl(0,55%,40%)]">{error}</p> : null}

      {loading || loadedKey !== requestKey ? (
        <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No {itemLabel}.</p>
      ) : (
        items.map((row) => (
          <article
            key={`${row.entityTable}-${row.entityId}`}
            className="rounded-xl border border-border bg-white p-3"
          >
            <p className="truncate text-sm font-bold">{row.title}</p>
            <p className="text-xs text-muted-foreground">
              #{row.entityId} · {row.entityTable.replace(/_/g, " ")}
              {row.parentEntityId != null ? ` · parent ${row.parentEntityId}` : ""}
              {" · "}
              {row.status}
              {row.country ? ` · ${row.country}` : ""}
            </p>
            {row.rejectionReason ? (
              <p className="mt-1 text-[11px] text-[hsl(0,50%,40%)]">{row.rejectionReason}</p>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {module === "wholesale" && row.entityTable === "wholesale_products" && (
                <>
                  <Link
                    className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
                    href={`/wholesale/seller/products/${row.entityId}/edit`}
                  >
                    {copy("edit")}
                  </Link>
                  <button
                    type="button"
                    className="rounded-lg bg-slate-100 px-3 py-2 text-sm"
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy(`hide-${row.entityId}`);
                      try {
                        await updateWholesaleProduct(row.entityId, { status: "hidden" });
                        await load();
                      } catch {
                        setError(copy("failed"));
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    {copy("hide")}
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={!!busy || row.status === "rejected"}
                onClick={() => void rejectOne(row)}
                className="rounded-lg border border-[hsl(0,40%,80%)] px-2 py-1 text-[11px] font-semibold text-[hsl(0,50%,40%)] disabled:opacity-40"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => void deleteOne(row)}
                className="rounded-lg bg-[hsl(0,55%,42%)] px-2 py-1 text-[11px] font-bold text-white disabled:opacity-40"
              >
                Delete
              </button>
            </div>
          </article>
        ))
      )}
    </div>
  );
}
