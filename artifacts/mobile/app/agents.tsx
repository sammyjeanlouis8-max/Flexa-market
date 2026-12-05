import { Redirect } from "expo-router";

/** Legacy route — redirect to Orders. */
export default function AgentsRedirect() {
  return <Redirect href="/orders" />;
}
