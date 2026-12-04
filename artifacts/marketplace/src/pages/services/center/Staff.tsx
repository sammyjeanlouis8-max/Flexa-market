import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  createServicesProfessional,
  fetchMyServicesBusiness,
  updateServicesProfessional,
  type ServicesProfessional,
} from "@/lib/servicesApi";
import { CenterNav } from "./CenterNav";

export default function ServicesCenterStaff() {
  const { businessId } = useParams<{ businessId: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell title="Staff">
        <Body id={Number(businessId)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ServicesProfessional[]>([]);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("stylist");
  const [busy, setBusy] = useState(false);

  function load() {
    setLoading(true);
    fetchMyServicesBusiness(id)
      .then((d) => setRows(d.professionals ?? []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, [id]);

  async function onAdd() {
    if (!fullName.trim()) return;
    setBusy(true);
    try {
      await createServicesProfessional(id, { fullName: fullName.trim(), role });
      setFullName("");
      load();
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(p: ServicesProfessional) {
    await updateServicesProfessional(id, p.id, { isActive: !p.isActive });
    load();
  }

  return (
    <div>
      <CenterNav businessId={id} />
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("services.loading")}</p>
      ) : rows.length === 0 ? (
        <ServicesEmpty title={t("services.emptyStaffTitle")} body="" />
      ) : (
        <div className="space-y-2">
          {rows.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 overflow-hidden rounded-full bg-[hsl(152,30%,94%)]">
                  {p.photoUrl ? <img src={p.photoUrl} alt="" className="h-full w-full object-cover" /> : null}
                </div>
                <div>
                  <p className="text-sm font-bold">{p.fullName}</p>
                  <p className="text-xs text-muted-foreground">{p.role} · {p.isActive ? "active" : "inactive"}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void toggleActive(p)}
                className="text-xs font-semibold text-[hsl(152,45%,40%)]"
              >
                {p.isActive ? "Deactivate" : "Activate"}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 space-y-2 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3">
        <p className="text-sm font-extrabold">{t("services.addProfessional")}</p>
        <input
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Full name"
          className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
        />
        <input
          value={role}
          onChange={(e) => setRole(e.target.value)}
          placeholder="Role"
          className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void onAdd()}
          className="rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("services.save")}
        </button>
      </div>
    </div>
  );
}
