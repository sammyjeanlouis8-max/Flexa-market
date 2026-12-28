/**
 * Web alias `/settings/identity` → native KYC.
 */
import { Redirect } from "expo-router";

export default function SettingsIdentityRedirect() {
  return <Redirect href="/kyc" />;
}
