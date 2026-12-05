import { Redirect } from "expo-router";

/** Legacy route — redirect to Orders. */
export default function WalletTransferRedirect() {
  return <Redirect href="/orders" />;
}
