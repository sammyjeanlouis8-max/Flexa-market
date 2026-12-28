import { Redirect } from "expo-router";

/** Legacy route — fintech apply UI not shipped in consumer store binary. */
export default function CreditScoreRedirect() {
  return <Redirect href="/orders" />;
}