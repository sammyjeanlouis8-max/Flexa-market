// EAS CLI 28 returns GraphQL objects. Older exports used flat fields.
export const buildChannel = (b) => b.updateChannel?.name ?? b.channel;
export const buildRuntime = (b) => b.runtime?.version ?? b.runtimeVersion;

// A finished build for one platform says nothing about the other platform.
export function targetPlatforms(target = "all") {
  if (target === "all") return ["ios", "android"];
  if (target === "ios" || target === "android") return [target];
  throw new Error("Invalid OTA platform");
}

export function matchingBuilds(builds, channel, fingerprints, target = "all") {
  return targetPlatforms(target).map((platform) => {
    const hash = fingerprints[platform];
    if (!/^[a-f0-9]{40}$/i.test(hash ?? "")) throw new Error(`Invalid ${platform} fingerprint`);
    const build = builds.find((b) =>
      b.status === "FINISHED" &&
      b.platform?.toLowerCase() === platform &&
      buildChannel(b) === channel &&
      buildRuntime(b) === hash
    );
    return { platform, hash, build };
  });
}
