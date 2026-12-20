// A finished build for one platform says nothing about the other platform.
export function matchingBuilds(builds, channel, fingerprints) {
  return ["ios", "android"].map((platform) => {
    const hash = fingerprints[platform];
    if (!/^[a-f0-9]{40}$/i.test(hash ?? "")) throw new Error(`Invalid ${platform} fingerprint`);
    const build = builds.find((b) =>
      b.status === "FINISHED" &&
      b.platform?.toLowerCase() === platform &&
      b.channel === channel &&
      (b.runtimeVersion || b.fingerprint?.hash || b.fingerprintHash) === hash
    );
    return { platform, hash, build };
  });
}
