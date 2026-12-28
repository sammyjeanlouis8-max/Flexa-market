type Gender = "male" | "female" | "other";
export type ProfileEditValues = {
  name: string;
  location?: string;
  bio?: string;
  avatar?: string;
  dateOfBirth?: string;
  gender?: Gender | "";
};

export function profileEditValues(user?: {
  name?: string | null;
  location?: string | null;
  bio?: string | null;
  avatar?: string | null;
  dateOfBirth?: unknown;
  gender?: unknown;
} | null): ProfileEditValues {
  const date = typeof user?.dateOfBirth === "string" ? user.dateOfBirth.trim().match(/^\d{4}-\d{2}-\d{2}/)?.[0] : "";
  const gender = user?.gender;
  return {
    name: user?.name ?? "",
    location: user?.location ?? "",
    bio: user?.bio ?? "",
    avatar: user?.avatar ?? "",
    dateOfBirth: date || "",
    gender: gender === "male" || gender === "female" || gender === "other" ? gender : "",
  };
}

/** Only send changed editable fields; never include phone or country in autosave. */
export function profileEditPatch(saved: ProfileEditValues, next: ProfileEditValues) {
  const patch: { name?: string; location?: string; bio?: string; avatar?: string; dateOfBirth?: string | null; gender?: Gender | null } = {};
  for (const field of ["name", "location", "bio", "avatar"] as const) {
    if (next[field] !== undefined && next[field] !== saved[field]) patch[field] = next[field];
  }
  if (next.dateOfBirth !== undefined && next.dateOfBirth !== saved.dateOfBirth) patch.dateOfBirth = next.dateOfBirth || null;
  if (next.gender !== undefined && next.gender !== saved.gender) patch.gender = next.gender || null;
  return patch;
}
