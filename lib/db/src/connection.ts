import { parseIntoClientConfig } from "pg-connection-string";
import type { ClientConfig } from "pg";

// Parse once. Passing a connectionString alongside ssl lets pg override TLS
// settings with query parameters, including sslmode=no-verify.
export function databaseConnection(url: string, caPem?: string): ClientConfig {
  const config = parseIntoClientConfig(url);
  if (config.connectionString) throw new Error("Nested database URL is not allowed");
  const host = config.host?.toLowerCase();
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" ||
    host === "[::1]" || host?.startsWith("/");
  if (local && !config.ssl) return { ...config, ssl: false };

  const ssl = typeof config.ssl === "object" ? config.ssl : {};
  const ca = caPem?.trim().replace(/\\n/g, "\n");
  return {
    ...config,
    ssl: { ...ssl, ...(ca ? { ca } : {}), rejectUnauthorized: true },
  };
}
