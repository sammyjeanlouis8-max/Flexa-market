import NativeWalletUnavailable from "@/components/NativeWalletUnavailable";

/** FM Wallet is intentionally unavailable on native Android/iOS. */
export default function WalletScreen() {
  return <NativeWalletUnavailable title="FM Wallet not available on mobile" />;
}
