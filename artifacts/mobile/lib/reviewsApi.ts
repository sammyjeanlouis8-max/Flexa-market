/**
 * Marketplace reviews — POST /api/reviews (order-bound verified purchase).
 */
import { getApiBase } from "./api";

export type CreateReviewBody = {
  sellerId: number;
  listingId?: number;
  /** Delivered purchase transaction id (orders/:id). Required. */
  orderId: number;
  rating: number;
  comment: string;
};

export type Review = {
  id: number;
  reviewerId: number;
  reviewerName?: string | null;
  sellerId: number;
  listingId?: number | null;
  orderId?: number | null;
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
      orderId: body.orderId,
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
