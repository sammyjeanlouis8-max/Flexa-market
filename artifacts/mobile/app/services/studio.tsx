import { Redirect } from "expo-router";

/** Legacy beauty alias — beauty studios belong to Séduire Beauty, not Flexa Services. */
export default function ServicesStudioRedirect() {
  return <Redirect href={"/beauty" as any} />;
}
