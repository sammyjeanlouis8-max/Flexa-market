import NativeWalletUnavailable from "@/components/NativeWalletUnavailable";

/** Agent / MonCash directory is wallet-adjacent — unavailable on native. */
export default function AgentsScreen() {
  return (
    <NativeWalletUnavailable title="Agents not available on mobile" />
  );
}
