/** Temporary fail-closed gate for NEW MonCash cashouts only. Existing reconciliation, refunds and topups remain independent. Only explicitly enable after provider Sandbox acceptance. */
export function monCashNewWithdrawalsEnabled(): boolean {
  return process.env.FLEXA_MONCASH_NEW_WITHDRAWALS_ENABLED === "true";
}
