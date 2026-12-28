/**
 * Stack entry `/music` — redirects into the Music tab catalog so there is
 * only one Flexa Music surface (avoids a second audio session / UI).
 */
import { Redirect } from "expo-router";

export default function MusicStackEntry() {
  return <Redirect href="/(tabs)/music" />;
}
