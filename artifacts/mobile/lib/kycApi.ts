import { uploadIdentity } from "../../../lib/identityUpload";
import { getApiBase } from "./api";

export type KycStatus = import("../../../lib/identityCopy").IdentityInfo & {
  status: "not_submitted" | "pending" | "approved" | "rejected" | string;
  documentType: string | null;
  rejectionReason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
};

type AuthOpts = { token: string; signal?: AbortSignal };

export async function fetchKycStatus(opts: AuthOpts): Promise<KycStatus> {
  const res = await fetch(`${getApiBase()}/kyc/status`, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
    },
    signal: opts.signal,
  });
  if (!res.ok) throw new Error(`KYC status failed (${res.status})`);
  return res.json();
}

export async function submitKyc(
  input: {
    docType: "national_id" | "passport" | "driving_license";
    documentUri: string;
    backUri: string | null;
    country: string;
    version: string;
    progress: (value: number) => void;
    consent: boolean;
    selfieUri: string;
    documentMime?: string;
    selfieMime?: string;
  },
  opts: AuthOpts,
): Promise<{ ok: boolean; status: string }> {
  const form = new FormData();
  form.append("docType", input.docType);
  form.append("version", input.version);
  form.append("country", input.country);
  form.append("consent", String(input.consent));
  if (input.backUri)
    form.append("back", {
      uri: input.backUri,
      name: "back.jpg",
      type: "image/jpeg",
    } as unknown as Blob);
  form.append("document", {
    uri: input.documentUri,
    name: "document.jpg",
    type: input.documentMime || "image/jpeg",
  } as unknown as Blob);
  form.append("selfie", {
    uri: input.selfieUri,
    name: "selfie.jpg",
    type: input.selfieMime || "image/jpeg",
  } as unknown as Blob);

  await uploadIdentity(
    getApiBase() + "/kyc/submit",
    opts.token,
    form,
    input.progress,
    opts.signal,
  );
  return { ok: true, status: "pending" };
}
