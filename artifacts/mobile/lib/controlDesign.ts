/** Copy for the native control center. Untranslated locales use the English catalog. */
const labels: Record<string, [string, string, string, string]> = {
  annonces: ["Reports", "Rapò", "Rapports", "Reportes"],
  videos: ["Videos", "Videyo", "Vidéos", "Videos"],
  avis: ["Comments", "Kòmantè", "Avis", "Comentarios"],
  dashboard: ["Home", "Akèy", "Accueil", "Inicio"],
  overview: ["Dashboard", "Tablo bò", "Tableau de bord", "Panel"],
  orders: ["Orders", "Kòmand", "Commandes", "Pedidos"],
  payments: ["Payments", "Peman", "Paiements", "Pagos"],
  analytics: ["Analytics", "Analiz", "Analyses", "Análisis"],
  more: ["More", "Plis", "Plus", "Más"],
  modules: ["All modules", "Tout modil yo", "Tous les modules", "Todos los módulos"],
  findModule: ["Search modules", "Chèche yon modil", "Rechercher un module", "Buscar un módulo"],
  all: ["All", "Tout", "Tous", "Todos"],
  recent: ["Most used", "Pi itilize", "Fréquents", "Frecuentes"],
  favorites: ["Favorites", "Favori", "Favoris", "Favoritos"],
  none: ["No results", "Pa gen rezilta", "Aucun résultat", "Sin resultados"],
  noStars: [
    "Tap a star to save a module.",
    "Peze zetwal la pou mete yon modil nan favori.",
    "Touchez une étoile pour ajouter un favori.",
    "Toca la estrella para guardar un favorito.",
  ],
  back: ["Back", "Retounen", "Retour", "Volver"],
  theme: ["Change theme", "Chanje tèm", "Changer de thème", "Cambiar tema"],
  country: ["Country", "Peyi", "Pays", "País"],
  global: ["Global", "Lemonn", "Monde", "Global"],
  assigned: ["Assigned area", "Zòn mwen", "Zone attribuée", "Zona asignada"],
  today: ["Today", "Jodi a", "Aujourd’hui", "Hoy"],
  "7d": ["7 days", "7 jou", "7 jours", "7 días"],
  "30d": ["30 days", "30 jou", "30 jours", "30 días"],
  year: ["Year", "Ane", "Année", "Año"],
  review: ["To review", "Pou verifye", "À vérifier", "Por revisar"],
  seeAll: ["See all", "Wè tout", "Tout voir", "Ver todo"],
  shortcuts: ["Shortcuts", "Rakousi", "Raccourcis", "Atajos"],
  metrics: ["Key figures", "Chif enpòtan", "Chiffres clés", "Indicadores"],
  visitors: ["Visitors", "Vizitè", "Visiteurs", "Visitantes"],
  revenue: ["Platform revenue", "Revni platfòm nan", "Revenus de la plateforme", "Ingresos de la plataforma"],
  sales: ["Sales", "Lavant", "Ventes", "Ventas"],
  accounts: ["Registered users", "Manm ki enskri", "Inscrits", "Registrados"],
  People: ["Management", "Jesyon", "Gestion", "Gestión"],
  Commerce: ["Commerce", "Komès", "Commerce", "Comercio"],
  Catalog: ["Catalog", "Katalòg", "Catalogue", "Catálogo"],
  Fulfillment: ["Logistics", "Lojistik", "Logistique", "Logística"],
  Support: ["Support", "Sipò", "Assistance", "Soporte"],
  Platform: ["Platform", "Platfòm", "Plateforme", "Plataforma"],
  Other: ["Other", "Lòt", "Autres", "Otros"],
  accountsByCountry: ["Accounts by country", "Kont pa peyi", "Comptes par pays", "Cuentas por país"],
  access: ["Access center", "Sant aksè", "Centre des accès", "Centro de acceso"],
  accessRefresh: ["Refresh", "Rafrechi", "Actualiser", "Actualizar"],
  accessRole: ["Role", "Wòl", "Rôle", "Rol"],
  accessScope: ["Assigned geographic scope", "Zòn yo ba ou", "Périmètre géographique assigné", "Ámbito geográfico asignado"],
  accessPermissions: ["Effective permissions", "Otorizasyon aktyèl", "Autorisations effectives", "Permisos efectivos"],
  accessError: ["Unable to verify access. Try again.", "Nou pa ka verifye aksè a. Eseye ankò.", "Impossible de vérifier les accès. Réessayez.", "No se pudo verificar el acceso. Inténtalo de nuevo."],
  accessLoading: ["Verifying access…", "N ap verifye aksè a…", "Vérification des accès…", "Verificando acceso…"],
  accessUnavailable: ["Not available for this role", "Pa disponib pou wòl sa a", "Indisponible pour ce rôle", "No disponible para este rol"],
  accessEnabled: ["Enabled", "Aktive", "Activé", "Activado"],
  accessUnenrolled: ["Not enrolled", "Poko aktive", "Non configuré", "Sin configurar"],
  accessUnknown: ["Status unavailable", "Eta a pa disponib", "Statut indisponible", "Estado no disponible"],
  accessManageMfa: ["Manage MFA", "Jere MFA", "Gérer la MFA", "Gestionar MFA"],
  mfaTitle: ["Two-step verification", "Verifikasyon an de etap", "Vérification en deux étapes", "Verificación en dos pasos"],
  mfaSetupHelp: ["Admin tools need an authenticator app. Add the setup key to your app, then enter the 6-digit code.", "Zouti admin yo mande yon aplikasyon otantifikasyon. Ajoute kle a nan aplikasyon ou, epi antre kòd 6 chif la.", "Les outils admin exigent une application d’authentification. Ajoutez la clé à votre application, puis saisissez le code à 6 chiffres.", "Las herramientas de administración requieren una aplicación de autenticación. Añade la clave a tu aplicación e introduce el código de 6 dígitos."],
  mfaVerifyHelp: ["Enter the code from your authenticator app, or a recovery code.", "Antre kòd ki nan aplikasyon otantifikasyon ou, oswa yon kòd sekou.", "Saisissez le code de votre application d’authentification ou un code de secours.", "Introduce el código de tu aplicación de autenticación o un código de recuperación."],
  mfaCode: ["Code", "Kòd", "Code", "Código"],
  mfaStart: ["Set up", "Konfigire", "Configurer", "Configurar"],
  mfaVerify: ["Verify", "Verifye", "Vérifier", "Verificar"],
  mfaSaved: ["I saved these codes", "Mwen sove kòd yo", "J’ai enregistré ces codes", "Guardé estos códigos"],
  mfaRecovery: ["Save these recovery codes now. They are shown only once.", "Sove kòd sekou sa yo kounye a. Y ap parèt yon sèl fwa.", "Enregistrez ces codes de secours maintenant. Ils ne s’affichent qu’une fois.", "Guarda estos códigos de recuperación ahora. Solo se muestran una vez."],
  mfaFailed: ["Something went wrong. Try again.", "Gen yon pwoblèm. Eseye ankò.", "Une erreur est survenue. Réessayez.", "Algo salió mal. Inténtalo de nuevo."],
  accessScopeNote: ["Actions remain subject to geographic scope and server checks.", "Aksyon yo toujou respekte zòn ou ak kontwòl sèvè a.", "Les actions restent soumises au périmètre et aux contrôles du serveur.", "Las acciones respetan el ámbito y los controles del servidor."],
  accessAllowed: ["Allowed", "Otorize", "Autorisé", "Permitido"],
  accessRestricted: ["Restricted", "Limite", "Restreint", "Restringido"],
  accessAuditNote: ["Only Super Admin can view all staff activity and search across orders, deliveries and reports. Other roles retain their permitted module pages.", "Se Super Admin sèlman ki ka wè tout aktivite ekip la epi chèche atravè kòmand, livrezon ak rapò. Lòt wòl yo kenbe paj modil ki otorize yo.", "Seul le Super Admin voit toute l'activité et recherche parmi les commandes, livraisons et signalements. Les autres rôles conservent leurs modules autorisés.", "Solo Super Admin ve toda la actividad y busca en pedidos, entregas y reportes. Los demás roles conservan sus módulos autorizados."],
  accessManageTeam: ["Manage admin team", "Jere ekip admin", "Gérer l’équipe admin", "Gestionar equipo admin"],
  access_users: ["User accounts", "Kont itilizatè", "Comptes utilisateurs", "Cuentas de usuarios"],
  access_bans: ["Ban accounts", "Bani kont", "Bannir des comptes", "Bloquear cuentas"],
  access_restrictions: ["Temporary restrictions", "Restriksyon tanporè", "Restrictions temporaires", "Restricciones temporales"],
  access_listings: ["Listings", "Anons", "Annonces", "Anuncios"],
  access_reports: ["Reports", "Siyalman", "Signalements", "Denuncias"],
  access_orders: ["Orders", "Kòmand", "Commandes", "Pedidos"],
  access_deliveries: ["Deliveries", "Livrezon", "Livraisons", "Entregas"],
  access_deliveryFinancialActions: ["Force delivery changes", "Fòse anile/fini livrezon", "Forcer annulation/fin de livraison", "Forzar cancelación/finalización de entrega"],
  access_payments: ["View payments", "Wè peman", "Consulter les paiements", "Ver pagos"],
  access_finance: ["Finance reconciliation", "Rekonsilyasyon finans", "Rapprochement financier", "Conciliación financiera"],
  access_refunds: ["Refunds", "Ranbousman", "Remboursements", "Reembolsos"],
  access_boosts: ["Boosts", "Pwomosyon", "Promotions", "Promociones"],
  access_globalSearch: ["Global search (role limited)", "Rechèch jeneral (selon wòl)", "Recherche globale (selon rôle)", "Búsqueda global (según rol)"],
  access_activityLogs: ["Own activity log", "Pwòp jounal aktivite", "Journal personnel", "Registro propio"],
  access_globalAudit: ["All staff audit logs", "Jounal tout ekip la", "Journal global d’audit", "Auditoría de todo el equipo"],
  access_adminTeam: ["Staff management", "Jesyon ekip", "Gestion du personnel", "Gestión de personal"],
  access_resetPasswords: ["Password recovery", "Rekipere modpas", "Récupération des mots de passe", "Recuperar contraseñas"],
  users: ["Users", "Itilizatè", "Utilisateurs", "Usuarios"],
  team: ["Admin team", "Ekip admin", "Équipe admin", "Equipo admin"],
  security: ["Security", "Sekirite", "Sécurité", "Seguridad"],
  activity: ["Activity", "Aktivite", "Activité", "Actividad"],
  flagged: ["Flagged accounts", "Kont ki siyale", "Comptes signalés", "Cuentas reportadas"],
  listings: ["Listings", "Anons", "Annonces", "Anuncios"],
  moderation: ["Moderation", "Moderasyon", "Modération", "Moderación"],
  signalements: ["Reported content", "Kontni ki siyale", "Signalements", "Denuncias"],
  reports: ["Reports", "Rapò", "Rapports", "Reportes"],
  appeals: ["Appeals", "Kontestasyon", "Recours", "Apelaciones"],
  deliveries: ["Deliveries", "Livrezon", "Livraisons", "Entregas"],
  support: ["Support", "Sipò", "Assistance", "Soporte"],
  "live-support": ["Live support", "Sipò an dirèk", "Assistance en direct", "Soporte en vivo"],
  "driver-applications": [
    "Driver applications",
    "Kandida chofè",
    "Candidatures livreurs",
    "Solicitudes de repartidores",
  ],
  "delivery-live": ["Live deliveries", "Livrezon an dirèk", "Livraisons en direct", "Entregas en vivo"],
  "push-notifications": ["Push notifications", "Notifikasyon", "Notifications", "Notificaciones"],
  "promo-videos": ["Promotional videos", "Videyo piblisite", "Vidéos publicitaires", "Videos promocionales"],
  "stripe-payments": ["Stripe payments", "Peman Stripe", "Paiements Stripe", "Pagos Stripe"],
  refunds: ["Recorded refunds", "Ranbousman", "Remboursements", "Reembolsos"],
  finance: ["Reconciliation", "Verifikasyon kont", "Rapprochement", "Conciliación"],
  rates: ["Rates", "To chanj", "Taux", "Tasas"],
  boosts: ["Boosts", "Pwomosyon", "Promotions", "Promociones"],
  actions: ["Admin actions", "Aksyon admin", "Actions admin", "Acciones de admin"],
  "audit-logs": ["Audit logs", "Jounal odit", "Journal d’audit", "Auditoría"],
  "broadcast-email": ["Broadcast email", "Voye imèl", "Diffusion par e-mail", "Enviar correo"],
  "broadcast-sms": ["Broadcast SMS", "Voye SMS", "Diffusion SMS", "Enviar SMS"],
  emergency: ["Emergency", "Ijans", "Urgence", "Emergencia"],
  mfa: ["Staff MFA", "Verifikasyon ekip la", "MFA du personnel", "MFA del personal"],
  "system-health": ["System health", "Eta sistèm nan", "État du système", "Estado del sistema"],
  search: ["Global search", "Rechèch jeneral", "Recherche globale", "Búsqueda global"],
  operations: ["Operations", "Operasyon", "Opérations", "Operaciones"],
  ai: ["AI control", "Kontwòl IA", "Contrôle IA", "Control de IA"],
  find: ["Search this list", "Chèche nan lis la", "Rechercher dans la liste", "Buscar en la lista"],
  findPage: ["Search this page", "Chèche nan paj la", "Rechercher sur cette page", "Buscar en esta página"],
  findListing: ["Search listings", "Chèche yon anons", "Rechercher une annonce", "Buscar un anuncio"],
  clear: ["Clear", "Efase", "Effacer", "Borrar"],
  pending: ["Pending", "An atant", "En attente", "Pendiente"],
  approved: ["Approved", "Apwouve", "Approuvé", "Aprobado"],
  rejected: ["Rejected", "Rejte", "Rejeté", "Rechazado"],
  approve: ["Approve", "Apwouve", "Approuver", "Aprobar"],
  reject: ["Reject", "Rejte", "Rejeter", "Rechazar"],
  paid: ["Paid", "Peye", "Payé", "Pagado"],
  delivered: ["Delivered", "Livre", "Livré", "Entregado"],
  processing: ["Processing", "An tretman", "En cours", "En proceso"],
  manual_pending: ["Awaiting verification", "Ap tann verifikasyon", "À vérifier", "Por verificar"],
  legacy_review: ["Under review", "An verifikasyon", "En vérification", "En revisión"],
  ready_to_ship: ["Ready to ship", "Pare pou voye", "Prêt à expédier", "Listo para enviar"],
  shipped: ["Shipped", "Sou wout", "Expédié", "Enviado"],
  blocked: ["Blocked", "Bloke", "Bloqué", "Bloqueado"],
  failed: ["Failed", "Echwe", "Échec", "Fallido"],
  completed: ["Completed", "Fini", "Terminé", "Completado"],
  refunded: ["Refunded", "Ranbouse", "Remboursé", "Reembolsado"],
  listingDetail: ["Listing details", "Detay anons lan", "Détail de l’annonce", "Detalles del anuncio"],
  paymentDetail: ["Payment details", "Detay peman an", "Détail du paiement", "Detalles del pago"],
  description: ["Description", "Deskripsyon", "Description", "Descripción"],
  payouts: ["Seller payouts", "Peman vandè yo", "Versements vendeurs", "Pagos a vendedores"],
  transactions: ["Transactions", "Tranzaksyon", "Transactions", "Transacciones"],
  calculation: ["Breakdown", "Kalkil peman an", "Détail du calcul", "Desglose"],
  total: ["Seller total", "Total pou vandè a", "Total vendeur", "Total del vendedor"],
  product: ["Product price", "Pri pwodui a", "Prix du produit", "Precio del producto"],
  commission: ["Flexa commission", "Komisyon Flexa", "Commission Flexa", "Comisión Flexa"],
  shipping: [
    "Seller delivery share",
    "Pati vandè a nan livrezon",
    "Part livraison vendeur",
    "Entrega del vendedor",
  ],
  timeline: ["Payment timeline", "Swivi peman an", "Suivi du paiement", "Seguimiento del pago"],
  proof: ["Delivery evidence", "Prèv livrezon an", "Preuve de livraison", "Prueba de entrega"],
  expected: ["Scheduled release", "Dat peman prevwa", "Versement prévu", "Pago previsto"],
  retry: ["Retry", "Eseye ankò", "Réessayer", "Reintentar"],
  page: ["Page", "Paj", "Page", "Página"],
  close: ["Close", "Fèmen", "Fermer", "Cerrar"],
  active: ["Active", "Aktif", "Active", "Activa"],
  expired: ["Expired", "Ekspire", "Expirée", "Vencida"],
  draft: ["Draft", "Bouyon", "Brouillon", "Borrador"],
  paused: ["Paused", "An poz", "En pause", "En pausa"],
  cancelled: ["Cancelled", "Anile", "Annulée", "Cancelada"],
  pending_review: ["Payment review", "Peman pou verifye", "Paiement à vérifier", "Pago por revisar"],
  sandbox: ["Test purchase", "Acha tès", "Achat test", "Compra de prueba"],
  rejectVideo: ["Reject video", "Rejte videyo a", "Rejeter la vidéo", "Rechazar el video"],
  rejectReason: ["Reason for rejection", "Rezon rejè a", "Motif du rejet", "Motivo del rechazo"],
  mediaReviews: ["Media reviews", "Revizyon medya", "Vérification des médias", "Revisión de medios"],
  needs_review: ["To review", "Pou revize", "À vérifier", "Por revisar"],
  noMediaReviews: ["No media to review", "Pa gen medya pou revize", "Aucun média à vérifier", "No hay medios por revisar"],
  acceptAppeal: ["Accept appeal", "Aksepte apèl la", "Accepter l’appel", "Aceptar la apelación"],
  upholdRejection: ["Keep rejection", "Kenbe rejè a", "Maintenir le rejet", "Mantener el rechazo"],
  verified: ["Verified", "Verifye", "Vérifié", "Verificado"],
  unverified: ["Unverified", "Pa verifye", "Non vérifié", "No verificado"],
  resolved: ["Resolved", "Rezoud", "Résolu", "Resuelto"],
  dismissed: ["Dismissed", "Klase", "Classé", "Descartado"],
  open: ["Open", "Ouvè", "Ouvert", "Abierto"],
  closed: ["Closed", "Fèmen", "Fermé", "Cerrado"],
  revoked: ["Revoked", "Retire", "Révoqué", "Revocado"],
  submitted: ["Submitted", "Soumèt", "Soumis", "Enviado"],
  under_review: ["Under review", "An verifikasyon", "En vérification", "En revisión"],
  suspended: ["Suspended", "Sispann", "Suspendu", "Suspendido"],
  needs_changes: ["Needs changes", "Bezwen chanjman", "Modifications requises", "Requiere cambios"],
  waiting: ["Waiting", "Ap tann", "En attente", "En espera"],
  driver_assigned: ["Driver assigned", "Chofè chwazi", "Chauffeur assigné", "Conductor asignado"],
  picked_up: ["Picked up", "Ranmase", "Récupéré", "Recogido"],
  on_the_way: ["On the way", "Sou wout", "En route", "En camino"],
  arrived: ["Arrived", "Rive", "Arrivé", "Llegó"],
  buyer_absent: ["Buyer absent", "Achtè absan", "Acheteur absent", "Comprador ausente"],
  hidden: ["Hidden", "Kache", "Masqué", "Oculto"],
  healthy: ["Healthy", "An bon eta", "Opérationnel", "Saludable"],
  degraded: ["Degraded", "Gen pwoblèm", "Dégradé", "Degradado"],
  overturned: ["Overturned", "Ranvèse", "Annulé", "Revocado"],
  upheld: ["Upheld", "Kenbe", "Maintenu", "Mantenido"],
  in_progress: ["In progress", "An kou", "En cours", "En curso"],
  waiting_customer: ["Awaiting customer", "Ap tann kliyan", "En attente du client", "Esperando al cliente"],
  grace_period: ["Grace period", "Peryòd gras", "Délai de grâce", "Periodo de gracia"],
  archived: ["Archived", "Achive", "Archivé", "Archivado"],
  traditional: ["Restaurant", "Restoran", "Restaurant", "Restaurante"],
  home_kitchen: ["Home kitchen", "Kizin lakay", "Cuisine à domicile", "Cocina en casa"],
  delivery: ["Delivery", "Livrezon", "Livraison", "Entrega"],
  // Record statuses, report targets and staff roles sent by the API.
  inactive: ["Inactive", "Inaktif", "Inactif", "Inactivo"],
  accepted: ["Accepted", "Aksepte", "Accepté", "Aceptado"],
  in_transit: ["On the way", "Sou wout", "En route", "En camino"],
  arriving: ["Arriving", "Ap rive", "Arrive bientôt", "Llegando"],
  canceled: ["Cancelled", "Anile", "Annulé", "Cancelado"],
  past_due: ["Payment late", "Peman an reta", "Paiement en retard", "Pago atrasado"],
  reviewing: ["Under review", "Ap revize", "En cours de vérification", "En revisión"],
  decided: ["Decided", "Deside", "Décidé", "Decidido"],
  overturn: ["Decision reversed", "Desizyon an chanje", "Décision annulée", "Decisión revertida"],
  uphold: ["Decision kept", "Desizyon an rete", "Décision maintenue", "Decisión mantenida"],
  needs_information: ["Information needed", "Manke enfòmasyon", "Informations requises", "Falta información"],
  manual_review: ["Manual review", "Revizyon manyèl", "Vérification manuelle", "Revisión manual"],
  published: ["Published", "Pibliye", "Publié", "Publicado"],
  ok: ["Working", "Mache byen", "Fonctionne", "Funciona"],
  critical: ["Critical", "Kritik", "Critique", "Crítico"],
  unavailable: ["Unavailable", "Pa disponib", "Indisponible", "No disponible"],
  disputed: ["Disputed", "Gen diskisyon", "En litige", "En disputa"],
  not_submitted: ["Not submitted", "Poko voye", "Non soumis", "Sin enviar"],
  target_listing: ["Listing", "Anons", "Annonce", "Anuncio"],
  target_user: ["User", "Itilizatè", "Utilisateur", "Usuario"],
  target_report: ["Report", "Siyalman", "Signalement", "Reporte"],
  target_comment: ["Comment", "Kòmantè", "Commentaire", "Comentario"],
  target_listing_comment: ["Comment", "Kòmantè", "Commentaire", "Comentario"],
  target_music_track: ["Music track", "Mizik", "Morceau", "Canción"],
  target_digital_listing: ["Digital service", "Sèvis dijital", "Service numérique", "Servicio digital"],
  role_superadmin: ["Super Admin", "Super Admin", "Super Admin", "Superadmin"],
  role_admin: ["Admin", "Admin", "Admin", "Admin"],
  role_moderator: ["Moderator", "Moderatè", "Modérateur", "Moderador"],
  role_support: ["Support", "Sipò", "Assistance", "Soporte"],
  role_user: ["Member", "Manm", "Membre", "Miembro"],
  sellers: ["Sellers", "Vandè", "Vendeurs", "Vendedores"],
};
export function controlLabel(lang: string, key: string, fallback = key) {
  return labels[key]?.[lang === "ht" ? 1 : lang === "fr" ? 2 : lang === "es" ? 3 : 0] ?? fallback;
}
export function searchKey(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export type ModuleHistory = { stars: string[]; visits: Record<string, number> };
export const emptyHistory: ModuleHistory = { stars: [], visits: {} };

export function readHistory(raw: string | null): ModuleHistory {
  try {
    const data = JSON.parse(raw ?? "{}");
    return {
      stars: Array.isArray(data.stars) ? data.stars.filter((x: unknown) => typeof x === "string") : [],
      visits: Object.fromEntries(
        Object.entries(data.visits ?? {}).filter(
          ([, n]) => typeof n === "number" && Number.isSafeInteger(n) && n > 0,
        ),
      ) as Record<string, number>,
    };
  } catch {
    return emptyHistory;
  }
}

// Start from the current permission-filtered catalog, never from persisted slugs.
export function filterModules<T extends { slug: string; title: string; desc: string }>(
  allowed: T[],
  lang: string,
  query: string,
  mode: string,
  history: ModuleHistory,
) {
  const q = searchKey(query);
  const rows = allowed.filter(
    (m) =>
      (mode !== "favorites" || history.stars.includes(m.slug)) &&
      (mode !== "recent" || history.visits[m.slug] > 0) &&
      searchKey([controlLabel(lang, m.slug), m.title, m.desc, m.slug].join(" ")).includes(q),
  );
  if (mode === "recent") rows.sort((a, b) => history.visits[b.slug] - history.visits[a.slug]);
  return rows;
}

export function amountText(value: unknown, currency?: string) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return "—";
  const unit = currency?.toUpperCase();
  return (
    (unit === "USD" ? "$" : unit ? unit + " " : "") +
    Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

export type Payout = {
  id: number;
  orderRef: string;
  status: "pending" | "paid" | "blocked";
  sellerName: string;
  sellerAvatar: string | null;
  currency: string;
  amount: number;
  commission: number | null;
  shipping: number | null;
  net: number | null;
  createdAt: string;
  deliveredAt: string | null;
  paidAt: string | null;
  scheduled: string | null;
  handoff: boolean;
  orderStatus: string;
  settlement: string;
};

export function payoutSubtotal(rows: Payout[], state: Payout["status"]) {
  const selected = rows.filter((row) => row.status === state);
  const unit = selected[0]?.currency;
  if (!unit || selected.some((row) => row.currency !== unit || row.net == null || !Number.isFinite(row.net)))
    return "—";
  return amountText(selected.reduce((sum, row) => sum + Math.round(row.net! * 100), 0) / 100, unit);
}
