import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { ServiceGallery } from "./ServiceGallery";
type Entry = {
  id: number;
  title: string;
  description: string;
  status: string;
  review: string;
  gallery: string[];
  category: string;
  cover: string | null;
  history?: {
    actor_id: number;
    action: string;
    created_at: string;
    meta: { reason?: string };
  }[];
};
export function ServiceModeration({ canEdit }: { canEdit: boolean }) {
  const [kind, setKind] = useState("local"),
    [offset, page] = useState(0),
    [rows, set] = useState<Entry[]>([]),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const url = "/api/services/admin/catalog/" + kind;
  const load = useCallback(
    async (signal?: AbortSignal) => {
      fail("");
      set([]);
      try {
        const data = await apiFetch<Entry[]>(url + "?offset=" + offset, {
          signal,
        });
        if (!signal?.aborted) set(data);
      } catch (e) {
        if (!signal?.aborted) fail(String(e));
      }
    },
    [url, offset],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);
  async function decide(row: Entry, action: string) {
    const reason = ["delete", "reject"].includes(action)
      ? window.prompt(action + " · Reason")?.trim()
      : "";
    if (
      reason === undefined ||
      (["delete", "reject"].includes(action) && !reason)
    )
      return;
    if (action === "delete" && !window.confirm("Remove " + row.title + "?"))
      return;
    const title =
      action === "edit" ? window.prompt("Title", row.title) : undefined;
    if (title === null) return;
    const description =
      action === "edit"
        ? window.prompt("Description", row.description)
        : undefined;
    if (description === null) return;
    lock(true);
    try {
      await apiFetch(url + "/" + row.id, {
        method: "PATCH",
        body: JSON.stringify({ action, reason, title, description }),
      });
      await load();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section className="mb-6 space-y-3 [&_button]:rounded-xl [&_button]:border [&_button]:p-3 [&_button]:text-sm [&_button]:font-bold">
      <div className="flex flex-wrap gap-2">
        {["local", "digital"].map((k) => (
          <button
            disabled={busy}
            className="capitalize aria-pressed:bg-green-700 aria-pressed:text-white"
            key={k}
            aria-pressed={k === kind}
            onClick={() => {
              setKind(k);
              page(0);
            }}
          >
            {k}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {rows.map((r) => (
        <details key={kind + r.id} className="rounded-xl border p-3">
          <summary className="cursor-pointer font-bold">
            {r.title} · {r.status} · {r.review}
          </summary>
          <ServiceGallery
            items={[r.cover, ...(r.gallery ?? [])]}
            title={r.title}
          />
          <p className="my-2 break-words">
            {r.category} · {r.description}
          </p>
          {!["draft", "archived", "deleted"].includes(r.status) && (
            <div className="flex flex-wrap gap-2">
              {[
                ...(["under_review", "rejected"].includes(r.review)
                  ? ["approve"]
                  : []),
                ...(r.review !== "rejected" ? ["reject"] : []),
                ...(["active", "published"].includes(r.status)
                  ? ["close"]
                  : r.status === "paused" ||
                      (r.status === "inactive" && r.review === "approved")
                    ? ["reopen"]
                    : []),
                ...(canEdit ? ["edit"] : []),
                "delete",
              ].map((a) => (
                <button
                  disabled={busy}
                  className="capitalize"
                  key={a}
                  onClick={() => void decide(r, a)}
                >
                  {a}
                </button>
              ))}
            </div>
          )}
          {r.history?.map((h, i) => (
            <p key={i} className="mt-2 text-xs">
              {new Date(h.created_at).toLocaleString()} · #{h.actor_id} ·{" "}
              {h.action} {h.meta.reason}
            </p>
          ))}
        </details>
      ))}
      <button disabled={busy || !offset} onClick={() => page(offset - 25)}>
        Previous
      </button>{" "}
      <button
        disabled={busy || rows.length < 25}
        onClick={() => page(offset + 25)}
      >
        Next
      </button>
    </section>
  );
}
