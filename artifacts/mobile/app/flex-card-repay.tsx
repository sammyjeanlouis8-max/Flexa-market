import { Redirect } from "expo-router";

/** Legacy route — redirect to Orders. */
export default function FlexCardRepayRedirect() {
  return <Redirect href="/orders" />;
}
