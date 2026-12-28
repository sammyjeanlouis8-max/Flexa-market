import { useTranslation } from "react-i18next";

type Props = {
  open: boolean;
  onVerify: () => void;
  onCancel: () => void;
};

/** Web modal for home-service customer identity requirement. */
export function CustomerHomeIdentityGate({ open, onVerify, onCancel }: Props) {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        background: "rgba(15,23,42,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          background: "#fff",
          borderRadius: 16,
          padding: 20,
          border: "1px solid #E2E8F0",
          boxShadow: "0 18px 40px rgba(15,23,42,0.18)",
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: "#ECFDF5",
            display: "grid",
            placeItems: "center",
            marginBottom: 12,
            color: "#146C43",
            fontWeight: 800,
          }}
        >
          ID
        </div>
        <h2 style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 800, color: "#0F172A" }}>
          {t("homeIdv.title", { defaultValue: "Verify your identity" })}
        </h2>
        <p style={{ margin: "0 0 16px", fontSize: 14, lineHeight: 1.45, color: "#475569" }}>
          {t("homeIdv.body", {
            defaultValue:
              "For everyone's safety, identity verification is required before requesting a service at your home.",
          })}
        </p>
        <button
          type="button"
          onClick={onVerify}
          style={{
            width: "100%",
            height: 48,
            borderRadius: 12,
            border: "none",
            background: "#146C43",
            color: "#fff",
            fontWeight: 800,
            cursor: "pointer",
          }}
        >
          {t("homeIdv.verifyCta", { defaultValue: "Verify my identity" })}
        </button>
        <button
          type="button"
          onClick={onCancel}
          style={{
            width: "100%",
            height: 44,
            marginTop: 8,
            borderRadius: 12,
            border: "none",
            background: "transparent",
            color: "#64748B",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          {t("common.cancel", { defaultValue: "Cancel" })}
        </button>
        <p style={{ margin: "12px 0 0", fontSize: 12, lineHeight: 1.4, color: "#94A3B8", textAlign: "center" }}>
          {t("homeIdv.footer", {
            defaultValue: "You only need to verify your identity once across Flexa Market.",
          })}
        </p>
      </div>
    </div>
  );
}
