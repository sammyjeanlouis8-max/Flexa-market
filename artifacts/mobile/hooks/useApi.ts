import { getBaseUrl } from "@/lib/apiBase";

export { getBaseUrl } from "@/lib/apiBase";

export function useApi() {
  return {
    authFetch: async (path: string, options?: RequestInit) => {
      const res = await fetch(`${getBaseUrl()}${path}`, options);
      return res;
    },
  };
}
