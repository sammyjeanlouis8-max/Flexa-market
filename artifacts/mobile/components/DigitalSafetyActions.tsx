import React, { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { blockUser, reportContent } from "@/lib/engagementApi";

const labels = {
  en: [
    "Report offer",
    "Report provider",
    "Block provider",
    "Cancel",
    "Sent to moderation",
    "Unable to complete. Try again.",
    "Hide their offers and stop messages between you?",
    "Inappropriate content",
    "Spam or fraud",
  ],
  ht: [
    "Rapòte òf la",
    "Rapòte founisè a",
    "Bloke founisè a",
    "Anile",
    "Ekip moderasyon an resevwa rapò a",
    "Sa pa mache. Eseye ankò.",
    "Kache òf li yo epi sispann mesaj ant nou?",
    "Kontni ki pa apwopriye",
    "Spam oswa fwod",
  ],
  fr: [
    "Signaler l’offre",
    "Signaler le prestataire",
    "Bloquer le prestataire",
    "Annuler",
    "Signalement transmis",
    "Échec. Réessayez.",
    "Masquer ses offres et empêcher les échanges de messages ?",
    "Contenu inapproprié",
    "Spam ou fraude",
  ],
  es: [
    "Reportar oferta",
    "Reportar proveedor",
    "Bloquear proveedor",
    "Cancelar",
    "Reporte enviado",
    "Error. Inténtalo de nuevo.",
    "¿Ocultar sus ofertas y dejar de intercambiar mensajes?",
    "Contenido inapropiado",
    "Spam o fraude",
  ],
};

export function DigitalSafetyActions({
  sellerId,
  listingId,
}: {
  sellerId: number;
  listingId?: number;
}) {
  const router = useRouter();
  const { token, user } = useAuth();
  const { lang } = useLanguage();
  const [busy, setBusy] = useState(false);
  if (
    !Number.isSafeInteger(sellerId) ||
    sellerId <= 0 ||
    Number(user?.id) === sellerId
  )
    return null;
  const l = labels[lang as keyof typeof labels] ?? labels.en;
  const prompt = (action: number) => {
    if (!token) return router.push("/auth/login");
    const submit = async (reason?: string) => {
      setBusy(true);
      try {
        if (action === 2) {
          await blockUser(sellerId, token);
          router.replace("/services/digital" as any);
        } else {
          await reportContent(
            {
              targetType: action === 0 ? "digital_listing" : "user",
              targetId: action === 0 ? listingId! : sellerId,
              reason: reason!,
            },
            token,
          );
          Alert.alert(l[4]);
        }
      } catch {
        Alert.alert(l[5]);
      } finally {
        setBusy(false);
      }
    };
    const cancel = { text: l[3], style: "cancel" as const };
    if (action === 2)
      Alert.alert(l[2], l[6], [
        cancel,
        { text: l[2], style: "destructive", onPress: () => void submit() },
      ]);
    else
      Alert.alert(l[action], undefined, [
        cancel,
        { text: l[7], onPress: () => void submit("Inappropriate content") },
        { text: l[8], onPress: () => void submit("Spam or fraud") },
      ]);
  };
  return (
    <View style={{ marginVertical: 12, paddingHorizontal: 16 }}>
      {(listingId ? [0, 1, 2] : [1, 2]).map((action) => (
        <Pressable
          key={action}
          accessibilityRole="button"
          disabled={busy}
          testID={"digital-safety-" + action}
          onPress={() => prompt(action)}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text
            style={{
              color: action === 2 ? "#B42318" : "#334155",
              fontWeight: "600",
            }}
          >
            {l[action]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
