export type RestrictionState = { isRestricted?: boolean; restrictionReason?: string | null; restrictedUntil?: string | null };
const labels = {
  "en": {
    "reasonRecorded": "Recorded reason: {{reason}}",
    "reasonMissing": "No specific reason was recorded. You can request a review; this is not proof of wrongdoing.",
    "reasonCategoryOnly": "Recorded category: {{category}}. No specific explanation was provided. You can request a review.",
    "categories": {
      "spam": "spam",
      "abuse": "abusive conduct",
      "suspicious_activity": "reported activity",
      "other": "other",
      "policy_violation": "policy violation",
      "fraud": "suspected fraud",
      "fake_account": "suspected fake account"
    },
    "title": "Your account has limited access.",
    "action": "You cannot send messages for now.",
    "until": "Restriction ends:",
    "support": "Contact support / request review"
  },
  "fr": {
    "reasonRecorded": "Motif enregistré : {{reason}}",
    "reasonMissing": "Aucun motif précis n’a été enregistré. Demandez un réexamen ; cela ne signifie pas que vous avez commis une faute.",
    "reasonCategoryOnly": "Catégorie enregistrée : {{category}}. Aucun motif précis n’a été fourni. Vous pouvez demander un réexamen.",
    "categories": {
      "spam": "spam",
      "abuse": "comportement abusif",
      "suspicious_activity": "activité signalée",
      "other": "autre",
      "policy_violation": "non-respect des règles",
      "fraud": "suspicion de fraude",
      "fake_account": "compte suspect"
    },
    "title": "Votre compte a un accès limité.",
    "action": "Vous ne pouvez pas envoyer de message pour le moment.",
    "until": "Fin de la restriction :",
    "support": "Contacter le support / demander un réexamen"
  },
  "ht": {
    "reasonRecorded": "Rezon ki anrejistre: {{reason}}",
    "reasonMissing": "Pa gen rezon presi ki anrejistre. Ou ka mande yon revizyon; sa pa vle di ou fè yon fot.",
    "reasonCategoryOnly": "Kategori ki anrejistre: {{category}}. Yo pa bay eksplikasyon presi. Ou ka mande yon revizyon.",
    "categories": {
      "spam": "spam",
      "abuse": "konpòtman abizif",
      "suspicious_activity": "aktivite siyale",
      "other": "lòt",
      "policy_violation": "vyolasyon règ",
      "fraud": "sispisyon fwòd",
      "fake_account": "kont sispèk"
    },
    "title": "Kont ou gen aksè limite.",
    "action": "Ou pa ka voye mesaj pou kounye a.",
    "until": "Restriksyon an fini:",
    "support": "Kontakte sipò / mande revizyon"
  },
  "es": {
    "reasonRecorded": "Motivo registrado: {{reason}}",
    "reasonMissing": "No se registró un motivo específico. Puedes pedir una revisión; esto no demuestra que hayas cometido una infracción.",
    "reasonCategoryOnly": "Categoría registrada: {{category}}. No se proporcionó un motivo específico. Puedes solicitar una revisión.",
    "categories": {
      "spam": "spam",
      "abuse": "conducta abusiva",
      "suspicious_activity": "actividad reportada",
      "other": "otro",
      "policy_violation": "incumplimiento de normas",
      "fraud": "sospecha de fraude",
      "fake_account": "cuenta sospechosa"
    },
    "title": "Tu cuenta tiene acceso limitado.",
    "action": "No puedes enviar mensajes por el momento.",
    "until": "Fin de la restricción:",
    "support": "Contactar con soporte / solicitar revisión"
  },
  "pt": {
    "reasonRecorded": "Motivo registrado: {{reason}}",
    "reasonMissing": "Nenhum motivo específico foi registrado. Você pode solicitar uma revisão; isso não comprova uma infração.",
    "reasonCategoryOnly": "Categoria registrada: {{category}}. Nenhum motivo específico foi informado. Você pode solicitar uma revisão.",
    "categories": {
      "spam": "spam",
      "abuse": "conduta abusiva",
      "suspicious_activity": "atividade sinalizada",
      "other": "outro",
      "policy_violation": "violação de regras",
      "fraud": "suspeita de fraude",
      "fake_account": "conta suspeita"
    },
    "title": "Sua conta tem acesso limitado.",
    "action": "Você não pode enviar mensagens no momento.",
    "until": "Fim da restrição:",
    "support": "Contatar suporte / solicitar revisão"
  }
};
export function activeRestriction(state: RestrictionState | null | undefined, now = Date.now()): boolean {
  if (!state?.isRestricted) return false;
  const expiry = state.restrictedUntil ? Date.parse(state.restrictedUntil) : NaN;
  return !Number.isFinite(expiry) || expiry > now;
}
export function restrictionNotice(state: RestrictionState, language: string) {
  const lang = language.split("-")[0] as keyof typeof labels;
  const text = labels[lang] ?? labels.en;
  const raw = typeof state.restrictionReason === "string" ? state.restrictionReason.trim().slice(0, 500) : "";
  const categoryKey = raw.toLowerCase() as keyof typeof text.categories;
  const category = Object.prototype.hasOwnProperty.call(text.categories, categoryKey) ? text.categories[categoryKey] : undefined;
  const reason = !raw || /^(banned|restricted|blocked|suspended) from native flexa control$/i.test(raw)
    ? text.reasonMissing
    : category ? text.reasonCategoryOnly.replace("{{category}}", category) : text.reasonRecorded.replace("{{reason}}", () => raw);
  const date = state.restrictedUntil ? new Date(state.restrictedUntil) : null;
  const expires = date && Number.isFinite(date.getTime()) ? text.until + " " + date.toLocaleDateString(language, { day: "numeric", month: "long", year: "numeric" }) : null;
  return { title: text.title, action: text.action, reason, expires, support: text.support };
}
export function restrictionFromError(error: unknown): RestrictionState | null {
  const e = error as { status?: number; body?: { code?: string; error?: string; restrictionReason?: string | null; restrictedUntil?: string | null } } | null;
  if (e?.status !== 403 || (e.body?.code !== "USER_RESTRICTED" && e.body?.error !== "USER_RESTRICTED")) return null;
  return {
    isRestricted: true,
    restrictionReason: typeof e.body?.restrictionReason === "string" ? e.body.restrictionReason : e.body?.restrictionReason === null ? null : undefined,
    restrictedUntil: typeof e.body?.restrictedUntil === "string" ? e.body.restrictedUntil : e.body?.restrictedUntil === null ? null : undefined,
  };
}
