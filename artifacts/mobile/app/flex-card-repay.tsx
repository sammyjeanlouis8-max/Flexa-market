import NativeWalletUnavailable from "@/components/NativeWalletUnavailable";

/** Flex Card repay is intentionally unavailable on native Android/iOS. */
export default function FlexCardRepayScreen() {
  return <NativeWalletUnavailable title="FM Card repay not available on mobile" />;
}