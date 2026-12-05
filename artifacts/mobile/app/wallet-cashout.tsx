import { Redirect } from "expo-router";

/** Legacy route — redirect to Orders. */
export default function WalletCashoutRedirect() {
  return <Redirect href="/orders" />;
}
