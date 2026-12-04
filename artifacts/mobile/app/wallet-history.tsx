import NativeWalletUnavailable from "@/components/NativeWalletUnavailable";

/** Wallet history is intentionally unavailable on native Android/iOS. */
export default function WalletHistoryScreen() {
  return <NativeWalletUnavailable title="Wallet history not available on mobile" />;
}
