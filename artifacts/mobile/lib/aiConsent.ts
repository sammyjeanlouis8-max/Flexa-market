import { Alert } from "react-native";

type Purpose = "calculator" | "chat" | "translation" | "photo";
const providers = "Google Gemini, Anthropic, Groq, OpenAI";
const copy = {
  ht: {
    title: "Pèmèt pataj ak sèvis AI?", allow: "Pèmèt fwa sa a", cancel: "Refize",
    calculator: "Pou fè kalkil la, CalcAI ka voye kesyon ou ak dènye mesaj nan konvèsasyon sa a bay sèvis sa yo",
    chat: "Pou reponn ou, FlexaBot ka voye mesaj ou, istwa resan konvèsasyon sa a ak enfòmasyon ki gen rapò ak kont ou bay sèvis sa yo",
    translation: "Pou tradui mesaj sa a, Flexa ka voye tèks li bay sèvis sa yo",
    photo: "Pou chèche pwodwi ki sanble, Flexa ap voye foto sa a bay Google Gemini. Ou ka chèche alamen tou.",
  },
  en: {
    title: "Share with AI services?", allow: "Allow once", cancel: "Decline",
    calculator: "To perform this calculation, CalcAI may send your question and recent conversation history to these services",
    chat: "To answer you, FlexaBot may send your message, recent chat history and relevant account details to these services",
    translation: "To translate this message, Flexa may send its text to these services",
    photo: "To find similar products, Flexa will send this photo to Google Gemini. You can also search manually.",
  },
  fr: {
    title: "Partager avec des services IA ?", allow: "Autoriser une fois", cancel: "Refuser",
    calculator: "Pour effectuer le calcul, CalcAI peut transmettre votre question et vos échanges récents aux services suivants",
    chat: "Pour vous répondre, FlexaBot peut envoyer votre message, vos échanges récents et les données pertinentes de votre compte aux services suivants",
    translation: "Pour traduire ce message, Flexa peut envoyer son texte aux services suivants",
    photo: "Pour trouver des produits similaires, Flexa enverra cette photo à Google Gemini. La recherche manuelle reste disponible.",
  },
  es: {
    title: "¿Compartir con servicios de IA?", allow: "Permitir una vez", cancel: "Rechazar",
    calculator: "Para hacer el cálculo, CalcAI puede enviar tu pregunta y los mensajes recientes a estos servicios",
    chat: "Para responderte, FlexaBot puede enviar tu mensaje, el historial reciente y datos relevantes de tu cuenta a estos servicios",
    translation: "Para traducir este mensaje, Flexa puede enviar su texto a estos servicios",
    photo: "Para buscar productos similares, Flexa enviará esta foto a Google Gemini. También puedes buscar manualmente.",
  },
};

function disclosure(lang: string, purpose: Purpose) {
  const locale = lang.split("-")[0];
  const text = copy[locale as keyof typeof copy] ?? copy.en;
  return { ...text, body: purpose === "photo" ? text.photo : text[purpose] + " (" + providers + ")." };
}

export function confirmAiSharing(lang: string, purpose: Purpose): Promise<boolean> {
  const text = disclosure(lang, purpose);
  return new Promise(resolve => Alert.alert(text.title, text.body, [
    { text: text.cancel, style: "cancel", onPress: () => resolve(false) },
    { text: text.allow, onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) }));
}
