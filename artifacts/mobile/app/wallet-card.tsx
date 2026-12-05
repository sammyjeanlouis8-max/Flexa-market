import { Redirect } from "expo-router";

/** Legacy route — redirect to Orders. */
export default function WalletCardRedirect() {
  return <Redirect href="/orders" />;
}
