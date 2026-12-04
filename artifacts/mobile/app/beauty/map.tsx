import { Redirect } from "expo-router";

/** Map view lives on discover with ?view=map. */
export default function BeautyMapRedirect() {
  return <Redirect href={"/beauty/discover?view=map" as any} />;
}
