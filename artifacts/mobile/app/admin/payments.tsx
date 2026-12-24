import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { FlexaControlShell } from "@/components/admin/FlexaControlShell";
import { AdminActionList } from "@/components/admin/AdminActionList";
import { SellerPayouts } from "@/components/admin/SellerPayouts";
import { Segments } from "@/components/admin/ControlUI";
import { useAdminControl } from "@/context/AdminControlContext";
import { useAuth } from "@/context/AuthContext";

function PaymentViews() {
  const { effectiveCountry, can, isSuperAdmin, role } = useAdminControl();
  const { user } = useAuth();
  const [mode, change] = useState("transactions");
  const finance = isSuperAdmin || (role === "admin" && !!user?.isAdmin && can("payments"));
  return (
    <>
      {finance && (
        <View style={s.tabs}>
          <Segments filled choices={["transactions", "payouts"]} value={mode} change={change} />
        </View>
      )}
      {finance && mode === "payouts" ? (
        <SellerPayouts key={effectiveCountry ?? "all"} country={effectiveCountry} />
      ) : (
        <AdminActionList kind="payments" title="Payments" />
      )}
    </>
  );
}
const s = StyleSheet.create({
  tabs: { width: "100%", maxWidth: 820, alignSelf: "center", paddingHorizontal: 16, paddingTop: 10 },
});

export default function AdminPayments() {
  return (
    <FlexaControlShell activeTab="payments">
      <PaymentViews />
    </FlexaControlShell>
  );
}
