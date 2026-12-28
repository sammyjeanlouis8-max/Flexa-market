/** The authenticated storage API returns a relative, signed put-proxy path.
 * Reject arbitrary absolute URLs, protocol-relative URLs and redirects before
 * attaching account credentials or uploading a user's private file. */
export function requireTrustedUploadPath(value: unknown): string {
  if (typeof value !== "string" || !/^\/api\/storage\/uploads\/put-proxy\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("Invalid storage upload destination");
  }
  return value;
}
