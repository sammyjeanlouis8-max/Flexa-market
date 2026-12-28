export function forceReviewCopy(language: string) {
  const copy = {
    en: ["Submit reviewed request", "Explain the evidence reviewed (5–600 characters)", "Awaiting Super Admin", "Being processed", "Action recorded; verify settlement separately", "Reviewed by", "Handled by", "Force complete", "Request closed: delivery already ended"],
    ht: ["Voye demann verifye", "Eksplike prèv ou verifye yo (5–600 karaktè)", "Ap tann Super Admin", "An kou", "Aksyon an anrejistre; verifye peman apa", "Verifye pa", "Trete pa", "Fòse fini", "Demann fèmen: livrezon an deja fini"],
    fr: ["Soumettre la demande vérifiée", "Décrire les preuves vérifiées (5–600 caractères)", "En attente du Super Admin", "En cours", "Action enregistrée ; vérifier le règlement séparément", "Vérifié par", "Traité par", "Forcer la fin", "Demande close : livraison terminée"],
    es: ["Enviar solicitud revisada", "Describir las pruebas revisadas (5–600 caracteres)", "Pendiente de Super Admin", "En proceso", "Acción registrada; verificar el pago aparte", "Revisado por", "Procesado por", "Forzar finalización", "Solicitud cerrada: entrega finalizada"],
    pt: ["Enviar solicitação verificada", "Descrever as provas verificadas (5–600 caracteres)", "Aguardando Super Admin", "Em processamento", "Ação registrada; verificar pagamento separadamente", "Verificado por", "Processado por", "Forçar conclusão", "Solicitação encerrada: entrega concluída"],
  };
  return copy[language.split("-")[0] as keyof typeof copy] ?? copy.en;
}
