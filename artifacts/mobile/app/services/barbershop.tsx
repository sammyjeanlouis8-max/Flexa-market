import { Redirect } from "expo-router";

/** Legacy beauty alias — send users to services hub. */
export default function ServicesBarbershopRedirect() {
  return <Redirect href={"/services" as any} />;
}
