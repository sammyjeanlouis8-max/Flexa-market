import { Clock, Loader2, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/contexts/auth";
import { useSEO } from "@/hooks/useSEO";
import { type IdentityInfo, identityCopy } from "../../../../lib/identityCopy";
import { uploadIdentity } from "../../../../lib/identityUpload";

function Evidence({ name, label }: { name: string; label: string }) {
  const [preview, setPreview] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  return (
    <label className="grid gap-2 rounded-xl border p-3 text-sm font-semibold">
      {label}
      <input
        className="w-full"
        required
        type="file"
        name={name}
        accept="image/png,image/jpeg"
        capture={name === "selfie" ? "user" : undefined}
        onChange={(e) =>
          setPreview(
            e.target.files?.[0] ? URL.createObjectURL(e.target.files[0]) : "",
          )
        }
      />
      {preview && (
        <img alt={label} className="h-36 object-contain" src={preview} />
      )}
    </label>
  );
}

export default function KYCVerification() {
  const { user } = useAuth();
  return <VerificationForm key={user?.id ?? "guest"} />;
}
function VerificationForm() {
  const { token } = useAuth(),
    { i18n } = useTranslation(),
    t = identityCopy(i18n.language);
  useSEO({ title: t("title"), path: "/kyc", noindex: true });
  const [info, set] = useState<IdentityInfo>(),
    [progress, report] = useState<number | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(false),
    [consent, agree] = useState(false),
    [type, choose] = useState("national_id"),
    [merchant, enter] = useState("");
  const run = useCallback(
    async (path = "status", body?: FormData | object) => {
      if (!token) return;
      wait(true);
      fail(false);
      try {
        const call = async (path: string, body?: FormData | object) => {
          const file = body instanceof FormData;
          if (file) {
            report(0);
            await uploadIdentity("/api/kyc/submit", token, body, report);
            return null;
          }
          const r = await fetch("/api/kyc/" + path, {
            method:
              path === "evidence"
                ? "DELETE"
                : path === "representative"
                  ? "PUT"
                  : body
                    ? "POST"
                    : "GET",
            headers: {
              Authorization: "Bearer " + token,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
            cache: "no-store",
          });
          if (!r.ok) throw Error();
          return r.status === 204 ? null : r.json();
        };
        const data = await call(path, body);
        if (path === "session") {
          window.location.assign(data.url);
          return;
        }
        const current = path === "status" ? data : await call("status");
        set(current);
        if (current.draftType) choose(current.draftType);
        agree(false);
      } catch {
        fail(true);
      } finally {
        report(null);
        wait(false);
      }
    },
    [token],
  );
  useEffect(() => {
    set(undefined);
    if (token) void run();
  }, [run, token]);
  const state = info?.identityStatus || "";
  useEffect(() => {
    if (!token || busy || !["IN_PROGRESS", "PENDING_REVIEW"].includes(state))
      return;
    const sync = () => {
      if (document.visibilityState === "visible" && navigator.onLine)
        void run();
    };
    const timer = setInterval(sync, 30000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
    };
  }, [state, run, token, busy]);
  const available =
    info && !["PENDING_REVIEW", "VERIFIED", "REVOKED"].includes(state);
  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-8">
      <div className="flex items-center justify-center gap-2 text-xl font-bold">
        <img
          src="/flexa-logo-v2.png"
          alt=""
          className="h-11 w-11 object-contain"
        />
        Flexa Market
      </div>
      <div className="rounded-3xl bg-gradient-to-b from-emerald-100 to-transparent p-6 text-center dark:from-emerald-950">
        <ShieldCheck className="mx-auto mb-3 size-16 text-green-700" />
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="mt-3">{t("intro")}</p>
      </div>
      {!token ? (
        <a href="/login">Flexa Market · {t("signIn")}</a>
      ) : (
        <>
          {busy && !info && <p role="status">{t("loading")}</p>}
          {error && <p role="alert">{t("error")}</p>}
          {info && (
            <Card className="space-y-4 p-5">
              <h2
                aria-live="polite"
                className="flex items-center gap-2 text-xl font-semibold"
              >
                {state === "PENDING_REVIEW" ? (
                  <Clock className="text-amber-600" />
                ) : (
                  <ShieldCheck />
                )}
                {t(state)}
              </h2>
              <p>{info.country}</p>
              {info.rejectionReason && <p>{info.rejectionReason}</p>}
              {state === "REJECTED" && (
                <Button disabled={busy} onClick={() => run("appeal", {})}>
                  {t("appeal")}
                </Button>
              )}
              {state === "VERIFIED" &&
                (info.suspended ? (
                  <p>{t("suspended")}</p>
                ) : (
                  <>
                    <a className="block text-green-700 underline" href="/sell">
                      {t("delivery")} →
                    </a>
                    {info.delegation && (
                      <>
                        <label className="block">
                          {t("merchant")}
                          <input
                            className="mt-2 block w-full rounded-lg border bg-transparent p-3"
                            inputMode="numeric"
                            placeholder={String(info.representativeFor ?? "")}
                            value={merchant}
                            onChange={(e) => enter(e.target.value)}
                          />
                        </label>
                        <Button
                          disabled={busy || !merchant}
                          onClick={() =>
                            run("representative", {
                              merchantId: Number(merchant),
                            })
                          }
                        >
                          {t("save")}
                        </Button>
                      </>
                    )}
                    {info.representativeFor && (
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          run("representative", { merchantId: null })
                        }
                      >
                        {t("remove")}
                      </Button>
                    )}
                  </>
                ))}
              {available &&
                (!info.hosted && !info.manual ? (
                  <p>{t("unavailable")}</p>
                ) : (
                  <>
                    {info.policy && (
                      <a
                        className="block underline text-green-700"
                        href={info.policy.noticeUrl}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {t("privacy")}
                      </a>
                    )}
                    <label className="flex gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => agree(e.target.checked)}
                      />
                      {t("consent")}
                    </label>
                    {info.hosted && (
                      <Button
                        className="w-full bg-green-700"
                        disabled={busy || !consent}
                        onClick={() =>
                          run("session", {
                            consent,
                            country: info.country,
                            version: info.policy?.version,
                          })
                        }
                      >
                        {t("continue")}
                      </Button>
                    )}
                    {info.manual && state !== "IN_PROGRESS" && (
                      <details open={!info.hosted}>
                        <summary className="cursor-pointer font-semibold">
                          {t("manual")}
                        </summary>
                        <form
                          className="mt-4 grid gap-4"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const data = new FormData(e.currentTarget);
                            data.set("country", info.country);
                            data.set("consent", String(consent));
                            data.set("version", info.policy?.version ?? "");
                            void run("submit", data);
                          }}
                        >
                          <select
                            name="docType"
                            className="rounded-lg border bg-background p-3"
                            aria-label={t("document")}
                            value={type}
                            onChange={(e) => {
                              const docType = e.target.value;
                              choose(docType);
                              void fetch("/api/kyc/draft", {
                                method: "PUT",
                                headers: {
                                  Authorization: "Bearer " + token,
                                  "Content-Type": "application/json",
                                },
                                body: JSON.stringify({ docType }),
                              })
                                .then((r) => {
                                  if (!r.ok) fail(true);
                                })
                                .catch(() => fail(true));
                            }}
                          >
                            {["national_id", "passport", "driving_license"].map(
                              (d) => (
                                <option key={d} value={d}>
                                  {t(d)}
                                </option>
                              ),
                            )}
                          </select>
                          <Evidence
                            key={type}
                            name="document"
                            label={t("document")}
                          />
                          {type !== "passport" && (
                            <Evidence
                              key={type + "back"}
                              name="back"
                              label={t("back")}
                            />
                          )}
                          <Evidence name="selfie" label={t("selfie")} />
                          <Button
                            disabled={busy || !consent}
                            className="bg-green-700"
                          >
                            {t("submit")}
                          </Button>
                        </form>
                      </details>
                    )}
                  </>
                ))}
            </Card>
          )}
          <Button variant="outline" disabled={busy} onClick={() => run()}>
            {busy && <Loader2 className="animate-spin" />}
            {t("retry")}
          </Button>
          {progress !== null && (
            <p role="status">
              {t("saving")} {progress}%
            </p>
          )}
          {info?.hasEvidence && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (window.confirm(t("confirmErase"))) void run("evidence");
              }}
            >
              {t("erase")}
            </Button>
          )}
          {!!info?.history.length && (
            <details>
              <summary>{t("history")}</summary>
              {info.history.map((h, i) => (
                <p key={i}>
                  {new Date(h.occurred_at).toLocaleString()} · {t(h.event)}
                </p>
              ))}
            </details>
          )}
        </>
      )}
    </main>
  );
}
