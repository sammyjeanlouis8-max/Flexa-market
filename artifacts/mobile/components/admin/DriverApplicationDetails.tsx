import React from "react";
import { Text, View } from "react-native";
import { useScreenText } from "@/hooks/useScreenText";
import { applicationDocuments } from "@/lib/adminRows";
import { PrivateThumb } from "./AdminPreview";
import { Field } from "./ControlRecords";
import { useControlUI } from "./ControlUI";

export function DriverApplicationDetails({ application: a }: { application: Record<string, any> }) {
  const c = useControlUI();
  const tr = useScreenText();
  const documents = applicationDocuments(a);
  const text = (...parts: unknown[]) => parts.filter(Boolean).join(" ") || "—";
  const lines: [string, string][] = [
    [tr("Phone"), text(a.callPhone || a.whatsappNumber)],
    [tr("Email"), text(a.userEmail)],
    [tr("Address"), [a.address, a.city, a.country].filter(Boolean).join(", ") || "—"],
    [tr("Vehicle"), text(a.vehicleType, a.vehicleBrand, a.vehicleModel, a.vehicleYear, a.vehicleColor)],
    [tr("Licence plate"), text(a.licensePlateNumber)],
    [tr("Licence number"), text(a.licenseNumber)],
    [tr("Licence expiry"), text(a.licenseExpiry)],
  ];
  return (
    <View style={{ gap: 8 }}>
      {lines.map(([label, value]) => <Field key={label} label={label} value={value} />)}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {documents.map(({ label, url }) => (
          <View key={label} style={{ width: 84, gap: 4 }}>
            <PrivateThumb uri={url} size={84} />
            <Text style={{ color: c.muted, fontSize: 11, lineHeight: 14 }}>{tr(label)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
