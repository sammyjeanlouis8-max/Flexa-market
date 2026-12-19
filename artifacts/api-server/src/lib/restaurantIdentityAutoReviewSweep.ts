/**
 * Restaurant identity stays pending until a reviewer decides.
 * A timer must not mark uploaded documents as verified.
 */
export async function sweepRestaurantIdentityAutoReviews(
  _now?: Date,
): Promise<{ scanned: number; approved: number; races: number }> {
  return { scanned: 0, approved: 0, races: 0 };
}
