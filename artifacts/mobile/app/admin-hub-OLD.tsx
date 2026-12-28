import { Redirect } from "expo-router";

/** Legacy admin hub — never open website admin from the store binary. */
export default function AdminHubOldRedirect() {
  return <Redirect href="/admin" />;
}
