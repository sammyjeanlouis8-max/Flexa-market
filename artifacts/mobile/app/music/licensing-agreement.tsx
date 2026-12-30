import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MusicShell } from "@/components/music/MusicShell";
import { useAuth } from "@/context/AuthContext";
import {
  fetchLicensingAgreementPreview,
  signLicensingAgreement,
} from "@/lib/musicApi";
import { musicTheme } from "@/lib/musicTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function MusicLicensingAgreementScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { token, user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [version, setVersion] = useState("1.0");
  const [done, setDone] = useState<{ agreementId: string; verificationId: string } | null>(null);

  const [legalName, setLegalName] = useState(user?.name ?? "");
  const [artistName, setArtistName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [country, setCountry] = useState("United States");
  const [address, setAddress] = useState("");
  const [signature, setSignature] = useState("");
  const [disclose, setDisclose] = useState("");
  const [cAge, setCAge] = useState(false);
  const [cRead, setCRead] = useState(false);
  const [cAuth, setCAuth] = useState(false);
  const [cRoyalties, setCRoyalties] = useState(false);
  const [cAudd, setCAudd] = useState(false);

  const load = useCallback(async () => {
    if (!token) {
      setError(tr("Sign in required"));
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLicensingAgreementPreview({ token });
      setBody(data.bodyTemplate || "");
      setVersion(data.contractVersion || "1.0");
      if (data.defaults) {
        setLegalName(data.defaults.artist_legal_name || user?.name || "");
        setArtistName(data.defaults.artist_name || user?.name || "");
        setEmail(data.defaults.artist_email || user?.email || "");
        setCountry(data.defaults.artist_country || "United States");
        setAddress(data.defaults.artist_address || "");
      }
      if (data.activeAgreement) {
        setDone({
          agreementId: data.activeAgreement.agreementId,
          verificationId: data.activeAgreement.verificationId,
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Could not load agreement"));
    } finally {
      setLoading(false);
    }
  }, [token, user?.name, user?.email]);

  useEffect(() => {
    void load();
  }, [load]);

  const onSign = async () => {
    if (!token) return;
    if (!cAge || !cRead || !cAuth || !cRoyalties || !cAudd) {
      setError(tr("Confirm all required declarations before signing."));
      return;
    }
    if (signature.trim().length < 2) {
      setError(tr("Electronic signature required."));
      return;
    }
    setSigning(true);
    setError(null);
    try {
      const result = await signLicensingAgreement(
        {
          artistLegalName: legalName,
          artistName,
          artistEmail: email,
          artistCountry: country,
          artistAddress: address,
          artistSignature: signature,
          confirmAge18: cAge,
          confirmReadUnderstood: cRead,
          confirmAuthority: cAuth,
          confirmNoPerStreamPromise: cRoyalties,
          confirmAuddNotOwnership: cAudd,
          discloseExistingDeals: disclose,
        },
        { token },
      );
      setDone({
        agreementId: result.agreementId,
        verificationId: result.verificationId,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Sign failed"));
    } finally {
      setSigning(false);
    }
  };

  return (
    <MusicShell showNav>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>{tr("Artist licensing agreement")}</Text>
        <Text style={styles.sub}>{tr("Contract version")} {version}</Text>

        {loading ? (
          <ActivityIndicator color={musicTheme.orange} style={{ marginTop: 24 }} />
        ) : done ? (
          <View style={styles.success}>
            <Feather name="check-circle" size={36} color={musicTheme.orange} />
            <Text style={styles.successTitle}>{tr("Agreement signed")}</Text>
            <Text style={styles.meta}>ID: {done.agreementId}</Text>
            <Text style={styles.meta}>{tr("Verification")}: {done.verificationId}</Text>
            <Pressable
              testID="music-licensing-continue-upload"
              style={styles.btn}
              onPress={() => router.replace("/music/upload")}
            >
              <Text style={styles.btnText}>{tr("Continue to upload")}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.bodyBox}>
              <Text style={styles.bodyText}>{body || tr("Agreement text unavailable.")}</Text>
            </View>

            <Text style={styles.label}>{tr("Legal name *")}</Text>
            <TextInput style={styles.input} value={legalName} onChangeText={setLegalName} />
            <Text style={styles.label}>{tr("Artist name *")}</Text>
            <TextInput style={styles.input} value={artistName} onChangeText={setArtistName} />
            <Text style={styles.label}>{tr("Email *")}</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Text style={styles.label}>{tr("Country *")}</Text>
            <TextInput style={styles.input} value={country} onChangeText={setCountry} />
            <Text style={styles.label}>{tr("Address")}</Text>
            <TextInput style={styles.input} value={address} onChangeText={setAddress} />
            <Text style={styles.label}>{tr("Existing deals disclosure (§7)")}</Text>
            <TextInput
              style={[styles.input, { minHeight: 72, textAlignVertical: "top" }]}
              value={disclose}
              onChangeText={setDisclose}
              multiline
            />
            <Text style={styles.label}>{tr("Electronic signature *")}</Text>
            <TextInput
              style={styles.input}
              value={signature}
              onChangeText={setSignature}
              placeholder={tr("Type your full legal name")}
              placeholderTextColor={musicTheme.muted}
            />

            {(
              [
                [cAge, setCAge, "I am at least 18 years old (§7)."],
                [cRead, setCRead, "I have read and understood this Agreement."],
                [cAuth, setCAuth, "I have authority to grant the stated rights (§8)."],
                [
                  cRoyalties,
                  setCRoyalties,
                  "I acknowledge no contractual per-stream payment is promised (§13).",
                ],
                [cAudd, setCAudd, "AudD match/no-match does not prove ownership (§10)."],
              ] as const
            ).map(([val, setVal, label], i) => (
              <Pressable
                key={i}
                style={styles.checkRow}
                onPress={() => setVal(!val)}
                disabled={signing}
              >
                <View style={[styles.check, val && styles.checkOn]}>
                  {val ? <Feather name="check" size={12} color={musicTheme.white} /> : null}
                </View>
                <Text style={styles.checkLabel}>{label}</Text>
              </Pressable>
            ))}

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              testID="music-licensing-sign"
              style={[styles.btn, signing && { opacity: 0.6 }]}
              onPress={() => void onSign()}
              disabled={signing}
            >
              {signing ? (
                <ActivityIndicator color={musicTheme.white} />
              ) : (
                <Text style={styles.btnText}>{tr("Sign agreement electronically")}</Text>
              )}
            </Pressable>
          </>
        )}
      </ScrollView>
    </MusicShell>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingBottom: 140, gap: 6 },
  title: { color: musicTheme.text, fontSize: 22, fontWeight: "900", marginTop: 8 },
  sub: { color: musicTheme.muted, fontSize: 12, marginBottom: 8 },
  bodyBox: {
    maxHeight: 280,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: musicTheme.border,
    backgroundColor: musicTheme.card,
    padding: 12,
    marginBottom: 8,
  },
  bodyText: { color: musicTheme.muted, fontSize: 11, lineHeight: 16, fontFamily: "monospace" },
  label: { color: musicTheme.muted, fontSize: 12, fontWeight: "700", marginTop: 8 },
  input: {
    backgroundColor: musicTheme.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: musicTheme.border,
    color: musicTheme.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 10 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: musicTheme.border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkOn: { backgroundColor: musicTheme.orange, borderColor: musicTheme.orange },
  checkLabel: { flex: 1, color: musicTheme.text, fontSize: 12, lineHeight: 17 },
  btn: {
    marginTop: 16,
    backgroundColor: musicTheme.orange,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: musicTheme.white, fontWeight: "800", fontSize: 15 },
  error: { color: "#f87171", fontSize: 13, marginTop: 8 },
  success: { alignItems: "center", gap: 10, paddingTop: 32 },
  successTitle: { color: musicTheme.text, fontSize: 18, fontWeight: "800" },
  meta: { color: musicTheme.muted, fontSize: 11 },
});
