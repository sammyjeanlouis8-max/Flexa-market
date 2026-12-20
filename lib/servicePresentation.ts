const translations = {
  en: [
    "My services",
    "Active",
    "Closed",
    "Draft",
    "Under review",
    "Rejected",
    "Close service",
    "Reopen service",
    "Preview",
    "Edit",
    "Delete",
    "Delete this service?",
    "Previous",
    "Next",
    "Close",
    "Move left",
    "All",
    "Provider reviews",
    "Media unavailable",
    "Publish",
    "Add a service",
  ],
  ht: [
    "Sèvis mwen",
    "Aktif",
    "Fèmen",
    "Bouyon",
    "An revizyon",
    "Refize",
    "Fèmen sèvis la",
    "Relouvri sèvis la",
    "Apèsi",
    "Modifye",
    "Efase",
    "Efase sèvis sa a?",
    "Anvan",
    "Apre",
    "Fèmen",
    "Deplase agoch",
    "Tout",
    "Revizyon pwofesyonèl la",
    "Medya pa disponib",
    "Pibliye",
    "Ajoute yon sèvis",
  ],
  fr: [
    "Mes services",
    "Actifs",
    "Fermés",
    "Brouillons",
    "En examen",
    "Refusés",
    "Fermer le service",
    "Rouvrir le service",
    "Aperçu",
    "Modifier",
    "Supprimer",
    "Supprimer ce service ?",
    "Précédent",
    "Suivant",
    "Fermer",
    "Déplacer à gauche",
    "Tous",
    "Avis sur le prestataire",
    "Média indisponible",
    "Publier",
    "Ajouter un service",
  ],
  es: [
    "Mis servicios",
    "Activos",
    "Cerrados",
    "Borradores",
    "En revisión",
    "Rechazados",
    "Cerrar servicio",
    "Reabrir servicio",
    "Vista previa",
    "Editar",
    "Eliminar",
    "¿Eliminar este servicio?",
    "Anterior",
    "Siguiente",
    "Cerrar",
    "Mover a la izquierda",
    "Todos",
    "Reseñas del proveedor",
    "Contenido no disponible",
    "Publicar",
    "Añadir servicio",
  ],
};
export function serviceCopy(language: string) {
  const lang = language.split("-")[0];
  const [
    mine,
    active,
    closed,
    draft,
    review,
    rejected,
    pause,
    reopen,
    preview,
    edit,
    remove,
    confirm,
    previous,
    next,
    exit,
    left,
    all,
    reviews,
    failed,
    publish,
    add,
  ] =
    translations[lang === "fr" || lang === "ht" || lang === "es" ? lang : "en"];
  return {
    mine,
    active,
    closed,
    draft,
    review,
    rejected,
    pause,
    reopen,
    preview,
    edit,
    remove,
    confirm,
    previous,
    next,
    exit,
    left,
    all,
    reviews,
    failed,
    publish,
    add,
  };
}
export function phase(s: { status?: string; reviewStatus?: string }) {
  if (s.status === "draft") return "draft";
  if (s.status === "inactive" || s.status === "paused") return "closed";
  if (s.status === "rejected" || s.reviewStatus === "rejected")
    return "rejected";
  if (
    s.status === "pending_review" ||
    s.status === "under_review" ||
    (s.reviewStatus && s.reviewStatus !== "approved")
  )
    return "review";
  return "active";
}
export const phases = [
  "all",
  "active",
  "closed",
  "draft",
  "review",
  "rejected",
] as const;
export function mediaList(urls: (string | undefined | null)[]) {
  return [
    ...new Set(urls.map((u) => u?.trim()).filter((u): u is string => !!u)),
  ];
}
export const videoUrl = (url: string) =>
  /\.(mp4|mov|m4v|webm)([?#]|$)/i.test(url);
export function moveLeft(items: string[], index: number) {
  const next = items.slice();
  if (index > 0 && index < items.length)
    next.splice(index - 1, 0, ...next.splice(index, 1));
  return next;
}
