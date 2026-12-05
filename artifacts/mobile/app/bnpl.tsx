import NativeWalletUnavailable from "@/components/NativeWalletUnavailable";

/** BNPL is wallet-adjacent checkout — unavailable on native. */
export default function BnplScreen() {
  return (
    <NativeWalletUnavailable title="Buy Now, Pay Later not available on mobile" />
  );
}
