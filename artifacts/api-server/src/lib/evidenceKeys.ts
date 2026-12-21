// Both Wasabi clients share a bucket. No public/media path may act on IDV data.
export function isEvidenceKey(key: string) {
  const reserved =
    /(?:^|\/)(?:kyc|driver-docs|(?:beauty|services|restaurant|seller|driver)-idv)(?:\/|$)/i;
  let value = key;
  for (let i = 0; i < 4; i++) {
    if (reserved.test(value.replaceAll("\\", "/"))) return true;
    if (!/%[0-9a-f]{2}/i.test(value)) return false;
    try {
      value = decodeURIComponent(value);
    } catch {
      return true;
    }
  }
  return true;
}

export function requireMediaKey(key: string) {
  if (isEvidenceKey(key)) throw Error("Private evidence is restricted");
}

export function validPrivateEndpoint(endpoint: string, region: string) {
  try {
    const u = new URL(endpoint);
    return (
      /^[a-z]{2}-[a-z]+-\d+$/.test(region) &&
      u.origin === endpoint &&
      (endpoint === `https://s3.${region}.wasabisys.com` ||
        (endpoint === "https://s3.wasabisys.com" && region === "us-east-1"))
    );
  } catch {
    return false;
  }
}
