import { Redirect } from "expo-router";

/** Legacy finance deep-link — native apps redirect to Orders. */
export default function WalletRedirect() {
  return <Redirect href="/orders" />;
}
