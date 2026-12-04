import { WalletUnavailable } from "@/components/WalletUnavailable";

/** Cash agent directory was wallet/MonCash adjacent — removed from native apps. */
export default function AgentsRemovedScreen() {
  return <WalletUnavailable title="Cash agents not available in the app" />;
}