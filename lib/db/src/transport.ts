// node-postgres parses connectionString last. Keep SSL settings there from
// overriding the trust policy passed to Pool. Never include the DSN in errors.
export function databaseTransport(
  connectionString: string,
  certificate = process.env.DATABASE_CA_CERT,
) {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw Error("Invalid PostgreSQL connection configuration");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname)
    throw Error("PostgreSQL host required");

  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  let secure = !local;
  for (const [name, value] of Array.from(url.searchParams)) {
    const key = name.toLowerCase();
    if (["host", "hostaddr", "connectionstring"].includes(key))
      throw Error("Configure the PostgreSQL host in the authority");
    if (key === "ssl" || key === "sslmode") {
      const mode = value.toLowerCase();
      if (["disable", "false", "0"].includes(mode)) {
        if (!local) throw Error("Remote PostgreSQL requires verified TLS");
      } else if (
        ["verify-full", "require", "verify-ca", "true", "1", "prefer"].includes(
          mode,
        )
      ) {
        secure = true;
      } else throw Error("Unsupported PostgreSQL transport mode");
      url.searchParams.delete(name);
    } else if (key.startsWith("ssl") || key === "uselibpqcompat") {
      throw Error("Use DATABASE_CA_CERT for PostgreSQL certificate trust");
    }
  }
  const ca = certificate?.trim().replaceAll("\\n", "\n");
  return {
    connectionString: url.href,
    ssl: secure
      ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) }
      : (false as const),
  };
}
