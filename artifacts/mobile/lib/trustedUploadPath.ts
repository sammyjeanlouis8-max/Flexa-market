/** Only accept the signed relative storage route issued by the trusted API. */
export function requireTrustedUploadPath(value: unknown): string {
  if (typeof value !== "string" || !/^\/api\/storage\/uploads\/put-proxy\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("Invalid storage upload destination");
  }
  return value;
}
