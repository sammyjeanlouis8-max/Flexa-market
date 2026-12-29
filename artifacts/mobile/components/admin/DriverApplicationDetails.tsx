import { Image } from "expo-image";
import React, { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useScreenText } from "@/hooks/useScreenText";
import { applicantName, applicationDocuments } from "@/lib/adminRows";
import { getBaseUrl as getApiBase } from "@/lib/apiBase";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { ControlSheet, useControlUI } from "./ControlUI";

/** Full application file: an admin must see the documents before deciding. */
export function DriverApplicationDetails({
  application: a,
  close,
  children,
}: {
  application: Record<string, any>;
  close: () => void;
  children: ReactNode;
}) {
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
    <ControlSheet title={applicantName(a)} close={close}>
      {lines.map(([label, value]) => (
        <View key={label} style={[s.line, { borderColor: c.border }]}>
          <Text style={{ color: c.muted, width: 118 }}>{label}</Text>
          <Text style={{ color: c.text, flex: 1, fontWeight: "600" }}>{value}</Text>
        </View>
      ))}
      {a.adminNote ? <Text style={{ color: c.muted }}>{tr("Team note: {0}", a.adminNote)}</Text> : null}
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: 17, fontWeight: "800" }}>
        {tr("Documents")} · {documents.length}
      </Text>
      {documents.length === 0 ? (
        <Text style={{ color: c.danger }}>{tr("No document was sent with this application.")}</Text>
      ) : (
        documents.map((d) => <DocumentPhoto key={d.label} label={tr(d.label)} url={d.url} />)
      )}
      {children}
    </ControlSheet>
  );
}

function DocumentPhoto({ label, url }: { label: string; url: string }) {
  const c = useControlUI();
  const tr = useScreenText();
  const { token } = useAuth();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const uri = resolveMediaUrl(url);
  // Private documents need the staff session. Never send it to another host.
  const ownApi = !!uri && uri.startsWith(getApiBase().replace(/\/api\/?$/, "") + "/api/");
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: c.text, fontWeight: "700" }}>{label}</Text>
      {failed || !uri ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
          style={[s.photo, s.failed, { backgroundColor: c.chip }]}
        >
          <Text style={{ color: c.danger, fontWeight: "600" }}>{tr("Could not load. Try again.")}</Text>
        </Pressable>
      ) : (
        <Image
          key={attempt}
          accessibilityLabel={label}
          source={{ uri, headers: ownApi && token ? { Authorization: `Bearer ${token}` } : undefined }}
          cachePolicy="none"
          contentFit="contain"
          onError={() => setFailed(true)}
          style={[s.photo, { backgroundColor: c.chip }]}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: "row", gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  photo: { width: "100%", height: 230, borderRadius: 12 },
  failed: { alignItems: "center", justifyContent: "center" },
});
