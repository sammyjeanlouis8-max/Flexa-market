import { Redirect } from "expo-router";

// Old notifications may still target this screen. Never initiate payment here.
export default function LegacyBoostRenew() {
  return <Redirect href="/my-boosts" />;
}
