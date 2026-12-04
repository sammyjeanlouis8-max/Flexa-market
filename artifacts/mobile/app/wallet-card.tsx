import NativeWalletUnavailable from "@/components/NativeWalletUnavailable";

/** FM Card is intentionally unavailable on native Android/iOS. */
export default function WalletCardScreen() {
  return <NativeWalletUnavailable title="FM Card not available on mobile" />;
}
