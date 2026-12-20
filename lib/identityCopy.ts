const copy = {
  title: [
    "Verify your identity",
    "Konfime idantite w",
    "Vérifiez votre identité",
    "Verifica tu identidad",
  ],
  intro: [
    "Only the person delivering needs verification. We reuse your valid Flexa verification.",
    "Se moun k ap livre a sèlman ki bezwen verifye. Nou itilize verifikasyon Flexa ki toujou valab.",
    "Seule la personne qui livre doit se vérifier. Votre vérification Flexa valide reste valable.",
    "Solo quien entrega debe verificarse. Reutilizamos tu verificación vigente de Flexa.",
  ],
  consent: [
    "I agree to identity checks using my ID and selfie, including facial matching and liveness checks for online verification.",
    "Mwen dakò pou yo verifye pyès mwen ak selfie mwen, epi konpare figi m ak verifye prezans mwen an dirèk pou verifikasyon sou entènèt.",
    "Je consens à la vérification de ma pièce et de mon selfie, avec comparaison faciale et contrôle de présence pour la vérification en ligne.",
    "Acepto la verificación de mi documento y selfie, incluida la comparación facial y prueba de vida para la verificación en línea.",
  ],
  continue: [
    "Continue securely",
    "Kontinye an sekirite",
    "Continuer en sécurité",
    "Continuar de forma segura",
  ],
  manual: [
    "Manual review",
    "Revizyon manyèl",
    "Examen manuel",
    "Revisión manual",
  ],
  national_id: [
    "National ID",
    "Kat idantite",
    "Carte nationale",
    "Documento nacional",
  ],
  passport: ["Passport", "Paspò", "Passeport", "Pasaporte"],
  driving_license: [
    "Driving licence",
    "Pèmi kondwi",
    "Permis de conduire",
    "Licencia de conducir",
  ],
  document: ["Document front", "Devan pyès la", "Recto", "Anverso"],
  back: ["Document back", "Dèyè pyès la", "Verso", "Reverso"],
  selfie: [
    "Take a selfie",
    "Pran yon selfie",
    "Prendre un selfie",
    "Tomar una selfie",
  ],
  submit: [
    "Submit for review",
    "Soumèt pou revizyon",
    "Envoyer pour examen",
    "Enviar a revisión",
  ],
  retry: [
    "Refresh status",
    "Rafrechi estati",
    "Actualiser le statut",
    "Actualizar estado",
  ],
  error: [
    "Unable to continue. Check your connection and retry.",
    "Pa ka kontinye. Tcheke koneksyon w epi eseye ankò.",
    "Impossible de continuer. Vérifiez la connexion et réessayez.",
    "No se pudo continuar. Comprueba tu conexión e inténtalo de nuevo.",
  ],
  unavailable: [
    "Verification unavailable. Contact support.",
    "Verifikasyon pa disponib. Kontakte sipò.",
    "Vérification indisponible. Contactez l’assistance.",
    "Verificación no disponible. Contacta con soporte.",
  ],
  appeal: [
    "Request another review",
    "Mande yon lòt revizyon",
    "Contester la décision",
    "Solicitar otra revisión",
  ],
  history: ["History", "Istwa", "Historique", "Historial"],
  merchant: [
    "Represent merchant (account ID)",
    "Reprezante machann (ID kont)",
    "Représenter le vendeur (ID)",
    "Representar al vendedor (ID)",
  ],
  save: ["Save", "Anrejistre", "Enregistrer", "Guardar"],
  remove: [
    "Stop representing",
    "Sispann reprezante",
    "Ne plus représenter",
    "Dejar de representar",
  ],
  delivery: [
    "Personal delivery",
    "Livrezon pèsonèl",
    "Livraison personnelle",
    "Entrega personal",
  ],
  suspended: [
    "Delivery suspended",
    "Livrezon sispann",
    "Livraison suspendue",
    "Entrega suspendida",
  ],
  NOT_VERIFIED: ["Not verified", "Pa verifye", "Non vérifié", "Sin verificar"],
  IN_PROGRESS: [
    "Resume verification",
    "Reprann verifikasyon",
    "Reprendre la vérification",
    "Reanudar verificación",
  ],
  PENDING_REVIEW: [
    "Under review",
    "An revizyon",
    "En cours d’examen",
    "En revisión",
  ],
  VERIFIED: [
    "Identity verified",
    "Idantite w verifye",
    "Identité vérifiée",
    "Identidad verificada",
  ],
  REJECTED: ["Rejected", "Refize", "Refusé", "Rechazada"],
  REVOKED: ["Revoked", "Revoke", "Révoqué", "Revocada"],
  EXPIRED: ["Expired", "Ekspire", "Expiré", "Caducada"],
  ADDITIONAL_INFORMATION_REQUIRED: [
    "More information needed",
    "Plis enfòmasyon nesesè",
    "Informations complémentaires requises",
    "Se necesita más información",
  ],
};
export function identityCopy(lang: string) {
  const i = Math.max(
    0,
    ["en", "ht", "fr", "es"].indexOf(lang.split("-")[0] || "en"),
  );
  return (key: string) =>
    copy[key as keyof typeof copy]?.[i] ?? key.replaceAll("_", " ");
}
export type IdentityInfo = {
  identityEligible: boolean;
  identityStatus: string;
  country: string;
  manual: boolean;
  hosted: boolean;
  suspended: boolean;
  representativeFor: number | null;
  rejectionReason: string | null;
  history: { event: string; occurred_at: string }[];
};
