export type ModulePublicationKey =
  | "wholesale"
  | "restaurant"
  | "beauty"
  | "services"
  | "autoparts";

export type ModuleReviewCounters = {
  module: ModulePublicationKey;
  totalSubmitted: number;
  underReview: number;
  approved: number;
  rejected: number;
};

export type ModuleUnderReviewBadges = Record<ModulePublicationKey, number>;

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchModuleUnderReviewBadges(): Promise<ModuleUnderReviewBadges> {
  const res = await fetch("/api/admin/module-reviews/badges", { headers: authHeaders() });
  if (!res.ok) throw new Error("Failed to load review badges");
  const data = await res.json();
  return data.badges as ModuleUnderReviewBadges;
}

export async function fetchModuleReviewCounters(opts?: {
  module?: ModulePublicationKey;
  country?: string;
  from?: string;
  to?: string;
}): Promise<ModuleReviewCounters[]> {
  const params = new URLSearchParams();
  if (opts?.module) params.set("module", opts.module);
  if (opts?.country) params.set("country", opts.country);
  if (opts?.from) params.set("from", opts.from);
  if (opts?.to) params.set("to", opts.to);
  const qs = params.toString();
  const res = await fetch(`/api/admin/module-reviews/counters${qs ? `?${qs}` : ""}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error("Failed to load review counters");
  const data = await res.json();
  return (data.counters ?? []) as ModuleReviewCounters[];
}

export type ModuleCatalogItem = {
  module: ModulePublicationKey;
  entityKind: "business" | "item";
  entityTable: string;
  entityId: number;
  parentEntityId: number | null;
  ownerId: number | null;
  country: string | null;
  title: string;
  status: string;
  reviewSubmittedAt: string | null;
  autoApproveAt: string | null;
  rejectionReason: string | null;
  rejectedAt: string | null;
  rejectedBy: number | null;
  coverImage?: string | null;
  description?: string | null;
};

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof (data as any)?.error === "string" ? (data as any).error : fallback;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchModuleCatalogItems(
  module: ModulePublicationKey,
  reviewStatus?: string,
  country?: string | null,
  catalog?: "local" | "digital",
): Promise<ModuleCatalogItem[]> {
  const params = new URLSearchParams();
  if (reviewStatus) params.set("reviewStatus", reviewStatus);
  if (catalog) params.set("catalog", catalog);
  if (country) params.set("country", country);
  const qs = params.size ? `?${params.toString()}` : "";
  const res = await fetch(`/api/admin/module-reviews/${module}/items${qs}`, {
    headers: authHeaders(),
  });
  const data = await parseJson<{ items?: ModuleCatalogItem[] }>(res, "Failed to load models");
  return data.items ?? [];
}

export async function rejectModuleCatalogItem(
  module: ModulePublicationKey,
  entityTable: string,
  entityId: number,
  reason: string,
  country?: string | null,
): Promise<void> {
  const res = await fetch(
    `/api/admin/module-reviews/${module}/${encodeURIComponent(entityTable)}/${entityId}/reject`,
    {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ reason, country: country || undefined }),
    },
  );
  await parseJson(res, "Reject failed");
}

export async function deleteModuleCatalogItem(
  module: ModulePublicationKey,
  entityTable: string,
  entityId: number,
  reason?: string,
  country?: string | null,
): Promise<void> {
  const res = await fetch(
    `/api/admin/module-reviews/${module}/${encodeURIComponent(entityTable)}/${entityId}/delete`,
    {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ reason: reason || "Deleted by admin", country: country || undefined }),
    },
  );
  await parseJson(res, "Delete failed");
}

export async function rejectAllModuleCatalogItems(
  module: ModulePublicationKey,
  body: { reason: string; scope?: "all" | "under_review" },
): Promise<{ rejected: number; attempted: number }> {
  const res = await fetch(`/api/admin/module-reviews/${module}/items/reject-all`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Reject all failed");
}

export async function deleteAllModuleCatalogItems(
  module: ModulePublicationKey,
  body?: { reason?: string; scope?: "all" | "rejected" },
): Promise<{ deleted: number; attempted: number }> {
  const res = await fetch(`/api/admin/module-reviews/${module}/items/delete-all`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body || { scope: "all" }),
  });
  return parseJson(res, "Delete all failed");
}
export async function approveDigitalCatalogItem(entityId: number, reason: string, country?: string | null): Promise<void> {
  const res = await fetch(`/api/admin/module-reviews/services/digital_service_listings/${entityId}/approve`, {
    method: "POST", headers: authHeaders(), body: JSON.stringify({ reason, country: country || undefined }),
  });
  await parseJson(res, "Approval failed");
}
