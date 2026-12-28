import { Redirect } from "expo-router";

export default function CateringListingRedirect() {
  return <Redirect href={"/restaurant/category/catering" as any} />;
}
