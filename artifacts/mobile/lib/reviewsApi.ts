/**
 * Marketplace reviews — POST /api/reviews (verified purchase when listingId set).
 */
import { getApiBase } from "./api";

export type CreateReviewBody = {
  sellerId: number;
  listingId?: number;
  rating: number;
  comment: string;
};

export type Review = {
  id: number;
  reviewerId: number;
  reviewerName?: string | null;
  sellerId: number;
  listingId?: number | null;
  rating: number;
  comment: string;
  isVerifiedPurchase?: boolean;
  createdAt?: string;
};

type AuthOpts = { token: string; signal?: AbortSignal };

export async function createReview(
  body: CreateReviewBody,
  opts: AuthOpts,
): Promise<Review> {
  const res = await fetch(`${getApiBase()}/reviews`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.token}`,
    },
    body: JSON.stringify({
      sellerId: body.sellerId,
      listingId: body.listingId,
      rating: body.rating,
      comment: body.comment.trim(),
    }),
    signal: opts.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Review failed (${res.status})`);
  }
  return data as Review;
}
