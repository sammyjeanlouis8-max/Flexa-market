import { Redirect } from "expo-router";

export default function BakeriesListingRedirect() {
  return <Redirect href={"/restaurant/category/bakery" as any} />;
}
