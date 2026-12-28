import { Redirect } from "expo-router";

/** Map view lives on discover with ?view=map. */
export default function ServicesMapRedirect() {
  return <Redirect href={"/services/discover?view=map" as any} />;
}
