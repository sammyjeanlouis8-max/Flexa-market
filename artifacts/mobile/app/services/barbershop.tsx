import { Redirect } from "expo-router";

/** Legacy beauty alias — Barbershop belongs to Séduire Beauty, not Flexa Services. */
export default function ServicesBarbershopRedirect() {
  return <Redirect href={"/beauty/barbershop" as any} />;
}
