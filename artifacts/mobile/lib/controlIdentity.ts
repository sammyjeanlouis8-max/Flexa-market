type Profile = { kycStatus?: string; isVerified?: boolean; hasIdentityEvidence?: boolean };

export function controlIdentity(profile: Profile) {
  if (profile.kycStatus === "pending") {
    if (profile.hasIdentityEvidence === true) return "pending";
    return profile.hasIdentityEvidence === false ? "incomplete" : "unknown";
  }
  if (profile.kycStatus === "approved" || profile.isVerified === true) return "approved";
  if (profile.kycStatus === "rejected") return "rejected";
  if (profile.kycStatus === "not_submitted") return "missing";
  return "unknown";
}
