/**
 * Flexa Music — Independent Artist Licensing Agreement v1.0 (e-sign)
 */
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, FileText, Loader2, AlertCircle } from "lucide-react";
import { Redirect, useLocation } from "wouter";
import { useAuth } from "@/contexts/auth";
import { isNativeMobileApp } from "@/lib/nativeMobileApp";

type PreviewPayload = {
  title: string;
  contractVersion: string;
  bodyTemplate: string;
  defaults: {
    artist_legal_name: string;
    artist_name: string;
    artist_email: string;
    artist_country: string;
    artist_address: string;
    artist_account_id: number;
  };
  eligibility: {
    ageKnown: boolean;
    isAtLeast18: boolean | null;
    kycStatus: string;
    identityVerified: boolean;
  };
  notes: string[];
  activeAgreement: {
    agreementId: string;
    verificationId: string;
    contractVersion: string;
    effectiveDate: string;
    expiresAt: string;
    integrityHash: string;
    signedAt: string;
  } | null;
};

export default function FlexaMusicLicensingAgreement() {
  if (isNativeMobileApp()) return <Redirect to="/music" replace />;
  return <BrowserLicensingAgreement />;
}

function BrowserLicensingAgreement() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [loading, setLoading] = useState(true);
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ agreementId: string; verificationId: string } | null>(null);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);

  const [legalName, setLegalName] = useState("");
  const [artistName, setArtistName] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("United States");
  const [address, setAddress] = useState("");
  const [signature, setSignature] = useState("");
  const [disclose, setDisclose] = useState("");
  const [cAge, setCAge] = useState(false);
  const [cRead, setCRead] = useState(false);
  const [cAuth, setCAuth] = useState(false);
  const [cRoyalties, setCRoyalties] = useState(false);
  const [cAudd, setCAudd] = useState(false);

  const authHeader = (): Record<string, string> => {
    const token = localStorage.getItem("flexamarket_token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/music/artist/licensing-agreement", { headers: authHeader() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not load agreement");
      setPreview(data as PreviewPayload);
      setLegalName(data.defaults?.artist_legal_name || user?.name || "");
      setArtistName(data.defaults?.artist_name || user?.name || "");
      setEmail(data.defaults?.artist_email || user?.email || "");
      setCountry(data.defaults?.artist_country || "United States");
      setAddress(data.defaults?.artist_address || "");
      if (data.activeAgreement) {
        setDone({
          agreementId: data.activeAgreement.agreementId,
          verificationId: data.activeAgreement.verificationId,
        });
      }
    } catch (err: any) {
      setError(err?.message || "Load failed");
    } finally {
      setLoading(false);
    }
  }, [user?.name, user?.email]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!cAge || !cRead || !cAuth || !cRoyalties || !cAudd) {
      setError("Confirm all required declarations before signing.");
      return;
    }
    if (signature.trim().length < 2) {
      setError("Electronic signature required (type your full legal name).");
      return;
    }
    setSigning(true);
    try {
      const res = await fetch("/api/music/artist/licensing-agreement/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({
          artistLegalName: legalName,
          artistName,
          artistEmail: email,
          artistCountry: country,
          artistAddress: address,
          artistSignature: signature,
          confirmAge18: cAge,
          confirmReadUnderstood: cRead,
          confirmAuthority: cAuth,
          confirmNoPerStreamPromise: cRoyalties,
          confirmAuddNotOwnership: cAudd,
          discloseExistingDeals: disclose,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Sign failed");
      setDone({
        agreementId: data.agreement?.agreementId,
        verificationId: data.agreement?.verificationId,
      });
    } catch (err: any) {
      setError(err?.message || "Sign failed");
    } finally {
      setSigning(false);
    }
  };

  const inp =
    "w-full border border-white/15 rounded-xl px-3.5 py-3 text-sm outline-none bg-black/30 text-white placeholder:text-white/40";
  const lbl = "block text-xs font-bold text-white/70 mb-1.5";

  if (!user) {
    return (
      <div className="flexa-music-shell min-h-screen flex items-center justify-center px-4">
        <p className="text-white/80 text-sm">Sign in to review and sign the artist licensing agreement.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flexa-music-shell min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin text-[#FF6B00]" size={28} />
      </div>
    );
  }

  if (done) {
    return (
      <div className="flexa-music-shell min-h-screen">
        <div className="max-w-lg mx-auto px-4 py-10 flex flex-col items-center gap-5 text-center">
          <div className="w-16 h-16 rounded-full bg-[#FF6B00]/20 flex items-center justify-center">
            <CheckCircle2 size={32} className="text-[#FF6B00]" />
          </div>
          <h1 className="text-2xl font-black text-white">Agreement signed</h1>
          <p className="text-sm text-white/70">
            Contract v{preview?.contractVersion || "1.0"} is active for 12 months (United States territory).
          </p>
          <div className="w-full rounded-2xl bg-white/5 border border-white/10 p-4 text-left text-xs text-white/80 space-y-1">
            <p>
              <span className="text-white/50">Agreement ID:</span> {done.agreementId}
            </p>
            <p>
              <span className="text-white/50">Verification:</span> {done.verificationId}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLocation("/music/upload")}
            className="w-full py-3 rounded-2xl font-bold text-[#111]"
            style={{ background: "#FF6B00" }}
          >
            Continue to upload
          </button>
          <button
            type="button"
            onClick={() => setLocation("/music")}
            className="w-full py-3 rounded-2xl border border-white/20 text-sm font-semibold text-white"
          >
            Back to Music
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flexa-music-shell min-h-screen" data-testid="music-licensing-agreement">
      <div className="max-w-2xl mx-auto px-3 pb-24 pt-3">
        <div className="flex items-center gap-3 mb-4">
          <button
            type="button"
            onClick={() => setLocation("/music/upload")}
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            <ArrowLeft size={16} className="text-white" />
          </button>
          <div className="flex items-center gap-2 text-white font-bold text-sm">
            <FileText size={16} className="text-[#FF6B00]" />
            Artist licensing agreement
          </div>
        </div>

        <h1 className="text-2xl font-black text-white mb-1">
          {preview?.title || "Independent Artist Music Licensing Agreement"}
        </h1>
        <p className="text-xs text-white/50 mb-4">Contract version {preview?.contractVersion || "1.0"}</p>

        {error ? (
          <div className="flex items-center gap-2 bg-red-950/40 border border-red-800 rounded-xl px-3 py-2.5 mb-4">
            <AlertCircle size={15} className="text-red-400 shrink-0" />
            <p className="text-sm text-red-300">{error}</p>
          </div>
        ) : null}

        {preview?.eligibility && preview.eligibility.isAtLeast18 === false ? (
          <div className="mb-4 rounded-xl border border-amber-700/50 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
            Artists must be at least 18 years old (§7).
          </div>
        ) : null}

        <div className="rounded-2xl border border-white/10 bg-black/40 p-4 mb-5 max-h-[42vh] overflow-y-auto">
          <pre className="whitespace-pre-wrap text-[11px] leading-relaxed text-white/80 font-mono">
            {preview?.bodyTemplate || "Agreement text unavailable."}
          </pre>
        </div>

        {preview?.notes?.length ? (
          <ul className="mb-5 space-y-1.5 text-[11px] text-white/55 list-disc pl-4">
            {preview.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ) : null}

        <form onSubmit={handleSign} className="space-y-3.5">
          <div>
            <label className={lbl}>Legal name *</label>
            <input className={inp} value={legalName} onChange={(e) => setLegalName(e.target.value)} required />
          </div>
          <div>
            <label className={lbl}>Artist name *</label>
            <input className={inp} value={artistName} onChange={(e) => setArtistName(e.target.value)} required />
          </div>
          <div>
            <label className={lbl}>Email *</label>
            <input
              className={inp}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label className={lbl}>Country *</label>
            <input className={inp} value={country} onChange={(e) => setCountry(e.target.value)} required />
          </div>
          <div>
            <label className={lbl}>Address</label>
            <input className={inp} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div>
            <label className={lbl}>Disclose existing publishing / distribution deals (§7)</label>
            <textarea
              className={`${inp} min-h-[72px]`}
              value={disclose}
              onChange={(e) => setDisclose(e.target.value)}
              placeholder="None, or describe existing agreements"
            />
          </div>
          <div>
            <label className={lbl}>Electronic signature (type full legal name) *</label>
            <input
              className={inp}
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              placeholder={legalName || "Your legal name"}
              required
            />
          </div>

          {(
            [
              [cAge, setCAge, "I am at least 18 years old (§7)."],
              [cRead, setCRead, "I have read and understood this Agreement."],
              [cAuth, setCAuth, "I have authority to grant the stated rights (§8)."],
              [
                cRoyalties,
                setCRoyalties,
                "I acknowledge no contractual per-stream payment is promised under the initial model (§13).",
              ],
              [
                cAudd,
                setCAudd,
                "I understand AudD match or no-match does not prove copyright ownership (§10).",
              ],
            ] as const
          ).map(([val, setVal, label], i) => (
            <label key={i} className="flex items-start gap-2.5 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={val}
                onChange={(e) => setVal(e.target.checked)}
                className="mt-0.5 accent-[#FF6B00]"
              />
              <span>{label}</span>
            </label>
          ))}

          <button
            type="submit"
            disabled={signing}
            className="w-full py-3.5 rounded-2xl font-bold text-[#111] disabled:opacity-60 flex items-center justify-center gap-2"
            style={{ background: "#FF6B00" }}
          >
            {signing ? <Loader2 size={18} className="animate-spin" /> : null}
            {signing ? "Signing…" : "Sign agreement electronically"}
          </button>
        </form>
      </div>
    </div>
  );
}
