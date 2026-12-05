import React from "react";
import { Text, StyleSheet, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { SellerNativeVerification } from "@/components/seller/SellerNativeVerification";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

/** Documents = Seller Identity KYC (shared with web WholesaleVerification). */
export default function SellerDocumentsScreen() {
  return (
    <WholesaleGate>
      <WholesaleShell
        title="Documents"
        subtitle="Upload identity / business docs for wholesale KYC"
      >
        <Text style={styles.note}>
          Same verification flow as Web · iOS · Android. Depot verification is separate under Admin.
        </Text>
        <View testID="wholesale-documents-kyc">
          <SellerNativeVerification module="wholesale" />
        </View>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  note: { color: T.muted, fontSize: 12, marginBottom: 10, lineHeight: 18 },
});
