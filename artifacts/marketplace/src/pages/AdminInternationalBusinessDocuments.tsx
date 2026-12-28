import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { isSuperAdminUser } from "@/lib/adminCountryAccess";
import {
  createIntlBusinessDocSetting,
  decideSellerIdentity,
  fetchIntlBusinessDocSettings,
  fetchPendingSellerIdentities,
  patchIntlBusinessDocSetting,
} from "@/lib/sellerVerificationApi";

export default function AdminInternationalBusinessDocuments() {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [docs, setDocs] = useState<Array<Record<string, any>>>([]);
  const [pending, setPending] = useState<Array<Record<string, any>>>([]);
  const [error, setError] = useState<string | null>(null);
  const [filterCountry, setFilterCountry] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    countryCode: "HT",
    countryName: "Haiti",
    documentKey: "",
    officialName: "",
    nameEn: "",
    nameFr: "",
    nameHt: "",
    nameEs: "",
    explanationEn: "",
    optional: true,
    legallyRequired: false,
    enabled: true,
    sortOrder: 0,
    notes: "",
  });

  const allowed = isSuperAdminUser(user as any);

  async function reload() {
    const [d, p] = await Promise.all([
      fetchIntlBusinessDocSettings(filterCountry || undefined),
      fetchPendingSellerIdentities(),
    ]);
    setDocs(d.documents || []);
    setPending(p.profiles || []);
  }

  useEffect(() => {
    if (isLoading) return;
    if (!allowed) {
      setLocation("/admin");
      return;
    }
    reload().catch((e: Error) => setError(e.message));
  }, [allowed, isLoading, filterCountry]);

  if (isLoading || !allowed) {
    return <div className="mx-auto max-w-3xl px-4 py-10 text-sm text-muted-foreground">Loading…</div>;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {t("sellerVerification.adminTitle", { defaultValue: "International Business Document Settings" })}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("sellerVerification.adminSubtitle", {
            defaultValue: "Super Admin catalog — changes apply without a new mobile build.",
          })}
        </p>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <section className="space-y-3 rounded-2xl border p-4">
        <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
          {t("sellerVerification.pendingReview", { defaultValue: "Identities needing extra review" })}
        </h2>
        {pending.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pending seller identity reviews.</p>
        ) : (
          <ul className="space-y-2">
            {pending.map((p) => (
              <li key={String(p.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm">
                <div>
                  <div className="font-semibold">{String(p.legalFullName)}</div>
                  <div className="text-xs text-muted-foreground">
                    {String(p.tradeName)} · {String(p.countryCode)} · user #{String(p.userId)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-bold text-white"
                    onClick={() =>
                      decideSellerIdentity(Number(p.id), "verified")
                        .then(reload)
                        .catch((e: Error) => setError(e.message))
                    }
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="rounded-lg bg-red-700 px-3 py-1 text-xs font-bold text-white"
                    onClick={() =>
                      decideSellerIdentity(Number(p.id), "rejected", "Manual review rejected")
                        .then(reload)
                        .catch((e: Error) => setError(e.message))
                    }
                  >
                    Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-2xl border p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-semibold">
            Filter country (ISO or name)
            <input
              value={filterCountry}
              onChange={(e) => setFilterCountry(e.target.value)}
              className="mt-1 block w-48 rounded-xl border px-3 py-2 text-sm"
              placeholder="HT / Haiti"
            />
          </label>
          <button type="button" className="rounded-lg border px-3 py-2 text-xs font-bold" onClick={() => reload().catch((e: Error) => setError(e.message))}>
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-2">Country</th>
                <th className="py-2 pr-2">Official name</th>
                <th className="py-2 pr-2">EN</th>
                <th className="py-2 pr-2">Optional</th>
                <th className="py-2 pr-2">Legal</th>
                <th className="py-2 pr-2">Enabled</th>
                <th className="py-2">Save</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={String(d.id)} className="border-b align-top">
                  <td className="py-2 pr-2 font-mono text-xs">{String(d.countryCode)}</td>
                  <td className="py-2 pr-2">
                    <input
                      className="w-full rounded border px-2 py-1 text-xs"
                      defaultValue={String(d.officialName || "")}
                      onBlur={(e) => {
                        d.officialName = e.target.value;
                      }}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className="w-full rounded border px-2 py-1 text-xs"
                      defaultValue={String(d.nameEn || "")}
                      onBlur={(e) => {
                        d.nameEn = e.target.value;
                      }}
                    />
                    <input
                      className="mt-1 w-full rounded border px-2 py-1 text-xs"
                      defaultValue={String(d.nameFr || "")}
                      placeholder="FR"
                      onBlur={(e) => {
                        d.nameFr = e.target.value;
                      }}
                    />
                    <input
                      className="mt-1 w-full rounded border px-2 py-1 text-xs"
                      defaultValue={String(d.nameHt || "")}
                      placeholder="HT"
                      onBlur={(e) => {
                        d.nameHt = e.target.value;
                      }}
                    />
                    <input
                      className="mt-1 w-full rounded border px-2 py-1 text-xs"
                      defaultValue={String(d.nameEs || "")}
                      placeholder="ES"
                      onBlur={(e) => {
                        d.nameEs = e.target.value;
                      }}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      type="checkbox"
                      defaultChecked={!!d.optional}
                      onChange={(e) => {
                        d.optional = e.target.checked;
                      }}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      type="checkbox"
                      defaultChecked={!!d.legallyRequired}
                      onChange={(e) => {
                        d.legallyRequired = e.target.checked;
                      }}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      type="checkbox"
                      defaultChecked={d.enabled !== false}
                      onChange={(e) => {
                        d.enabled = e.target.checked;
                      }}
                    />
                  </td>
                  <td className="py-2">
                    <button
                      type="button"
                      className="rounded bg-neutral-900 px-2 py-1 text-xs font-bold text-white"
                      onClick={() =>
                        patchIntlBusinessDocSetting(Number(d.id), {
                          officialName: d.officialName,
                          nameEn: d.nameEn,
                          nameFr: d.nameFr,
                          nameHt: d.nameHt,
                          nameEs: d.nameEs,
                          optional: d.optional,
                          legallyRequired: d.legallyRequired,
                          enabled: d.enabled,
                        })
                          .then(reload)
                          .catch((e: Error) => setError(e.message))
                      }
                    >
                      Save
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border p-4">
        <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Add document type</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["countryCode", "ISO country"],
              ["countryName", "Country name"],
              ["documentKey", "Document key"],
              ["officialName", "Official name"],
              ["nameEn", "Name EN"],
              ["nameFr", "Name FR"],
              ["nameHt", "Name HT"],
              ["nameEs", "Name ES"],
              ["explanationEn", "Explanation EN"],
              ["notes", "Notes"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="text-xs font-semibold">
              {label}
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                value={(form as any)[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.optional} onChange={(e) => setForm((f) => ({ ...f, optional: e.target.checked }))} />
            Optional
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.legallyRequired}
              onChange={(e) => setForm((f) => ({ ...f, legallyRequired: e.target.checked }))}
            />
            Legally required
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.enabled} onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))} />
            Enabled
          </label>
        </div>
        <button
          type="button"
          disabled={saving}
          className="rounded-xl bg-[hsl(24,90%,45%)] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          onClick={async () => {
            setSaving(true);
            setError(null);
            try {
              await createIntlBusinessDocSetting(form);
              setForm((f) => ({ ...f, documentKey: "", officialName: "", nameEn: "" }));
              await reload();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Create failed");
            } finally {
              setSaving(false);
            }
          }}
        >
          Add document type
        </button>
      </section>
    </div>
  );
}
