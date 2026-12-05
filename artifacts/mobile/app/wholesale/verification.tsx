import React from "react";
import { View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { SellerNativeVerification } from "@/components/seller/SellerNativeVerification";

/**
 * Unified KYC for Flexa Wholesale — same Seller Identity pipeline as web
 * (module=wholesale), plus depot verification via Admin.
 */
export default function SellerVerificationScreen() {
  return (
    <WholesaleGate>
      <WholesaleShell
        title="Seller verification"
        subtitle="Identity KYC · then verify a depot to publish"
      >
        <View testID="wholesale-kyc-native">
          <SellerNativeVerification module="wholesale" />
        </View>
      </WholesaleShell>
    </WholesaleGate>
  );
}
