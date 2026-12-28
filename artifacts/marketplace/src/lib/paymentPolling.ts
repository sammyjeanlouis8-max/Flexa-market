type Payment = {
  status: string;
  paymentState?: string;
  transaction?: { id: number } | null;
};

export function needsVerification(payment: Payment) {
  const state = payment.paymentState || payment.status;
  return state === "pending" || state === "processing" || state === "unpaid"
    || (state === "paid" && !payment.transaction?.id);
}

// Only poll the read endpoint, never resubmit checkout. Leave manual retry
// available if an asynchronous payment takes longer than a minute.
export function verificationDelay(payment: Payment, retries: number) {
  if (!needsVerification(payment) || retries >= 12) return null;
  return retries < 2 ? 2000 : 5000;
}
