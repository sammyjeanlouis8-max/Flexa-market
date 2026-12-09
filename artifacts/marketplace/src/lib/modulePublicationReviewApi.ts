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