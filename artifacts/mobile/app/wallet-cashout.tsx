import NativeWalletUnavailable from "@/components/NativeWalletUnavailable";

/** MonCash / cash-out is intentionally unavailable on native Android/iOS. */
export default function WalletCashoutScreen() {
  return <NativeWalletUnavailable title="MonCash cash-out not available on mobile" />;
}
