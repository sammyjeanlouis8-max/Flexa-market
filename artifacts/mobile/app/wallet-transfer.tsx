import NativeWalletUnavailable from "@/components/NativeWalletUnavailable";

/** Money transfer is intentionally unavailable on native Android/iOS. */
export default function WalletTransferScreen() {
  return <NativeWalletUnavailable title="Money transfer not available on mobile" />;
}
