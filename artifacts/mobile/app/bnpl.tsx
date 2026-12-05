import { Redirect } from "expo-router";

/** Legacy route — redirect to Orders. */
export default function BnplRedirect() {
  return <Redirect href="/orders" />;
}
