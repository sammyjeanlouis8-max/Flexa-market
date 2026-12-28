import { Redirect } from "expo-router";

/** Legacy alias — some gates historically pushed `/login`. */
export default function LoginAlias() {
  return <Redirect href="/auth/login" />;
}
