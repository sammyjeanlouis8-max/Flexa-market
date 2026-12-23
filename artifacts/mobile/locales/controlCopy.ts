const copy = {
  "en": {
    "reject": "Reject",
    "del": "Delete",
    "cancel": "Cancel",
    "rejectPrompt": "Mark this listing as prohibited, remove it from public view and notify the seller?",
    "deletePrompt": "Permanently delete this listing and its comments? This cannot be undone. Unused paid Boost time may be refunded.",
    "reason": "Prohibited content under Flexa Market rules.",
    "success": "Action completed",
    "failure": "Action failed",
  },
  "ht": {
    "reject": "Rejte",
    "del": "Efase",
    "cancel": "Anile",
    "rejectPrompt": "Make anons sa a kòm kontni entèdi, retire l pou piblik la epi avèti vandè a?",
    "deletePrompt": "Efase anons sa a ak kòmantè li yo pou toutbon? Ou p ap ka defèt aksyon sa a. Vandè a ka jwenn ranbousman pou tan Boost ki rete a.",
    "reason": "Kontni sa a entèdi dapre règ Flexa Market yo.",
    "success": "Aksyon an fèt",
    "failure": "Aksyon an echwe",
  },
  "fr": {
    "reject": "Rejeter",
    "del": "Supprimer",
    "cancel": "Annuler",
    "rejectPrompt": "Classer cette annonce comme interdite, la retirer et prévenir le vendeur ?",
    "deletePrompt": "Supprimer définitivement cette annonce et ses commentaires ? Cette action est irréversible. Le temps de Boost restant peut être remboursé.",
    "reason": "Contenu interdit par les règles de Flexa Market.",
    "success": "Action effectuée",
    "failure": "Échec de l’action",
  },
  "es": {
    "reject": "Rechazar",
    "del": "Eliminar",
    "cancel": "Cancelar",
    "rejectPrompt": "¿Marcar el anuncio como prohibido, retirarlo y avisar al vendedor?",
    "deletePrompt": "¿Eliminar el anuncio y sus comentarios para siempre? No se puede deshacer. El tiempo de Boost restante podría reembolsarse.",
    "reason": "Contenido prohibido según las normas de Flexa Market.",
    "success": "Acción completada",
    "failure": "Error al realizar la acción",
  }
};

export function controlCopy(lang: string) {
  return lang === "ht" || lang === "fr" || lang === "es" ? copy[lang] : copy.en;
}
