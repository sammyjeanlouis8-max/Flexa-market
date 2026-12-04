import { WalletUnavailable } from "@/components/WalletUnavailable";

/** Former P2P / Wholesale wallet bridge — removed from native apps. */
export default function WalletTransferRemovedScreen() {
  return (
    <WalletUnavailable
      title="Money transfer not available in the app"
      extraAction={{ label: "Flexa Wholesale (chat)", href: "/wholesale" }}
    />
  );
}
