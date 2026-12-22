/**
 * Seller-facing listing moderation notices:
 * - Bell notification
 * - Official "Message System" conversation (Messages inbox)
 *
 * Localized from users.preferred_language (en | fr | ht | es).
 */
import { db, usersTable, notificationsTable, conversationsTable, messagesTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { logger } from "./logger";

const SYSTEM_EMAIL = "system-notifications@flexamarket.internal";
const SYSTEM_NAME = "Message System";
export const SYSTEM_NOTIFICATIONS_TYPE = "system_notifications";

type Lang = "en" | "fr" | "ht" | "es";
type ModerationEvent = "pending" | "manual_review" | "approved" | "rejected";

function normalizeLang(raw: string | null | undefined): Lang {
  const code = String(raw || "en").toLowerCase().slice(0, 2);
  if (code === "fr" || code === "ht" || code === "es") return code;
  return "en";
}

function copyFor(
  event: ModerationEvent,
  lang: Lang,
  title: string,
): { bellType: string; preview: string; body: string } {
  const t = title.trim() || (lang === "fr" ? "votre annonce" : lang === "ht" ? "anons ou a" : lang === "es" ? "tu anuncio" : "your listing");
  const messages: Record<ModerationEvent, Record<Lang, { preview: string; body: string; bellType: string }>> = {
    pending: {
      en: {
        bellType: "moderation_pending",
        preview: "Your listing is under review",
        body:
          `Your listing “${t}” is under review.\n\n` +
          `Our AI is running a quick safety check (about 5–10 minutes).\n` +
          `It is saved in My listings and will appear on Home after approval.\n` +
          `We will message you here when the review is complete.`,
      },
      fr: {
        bellType: "moderation_pending",
        preview: "Votre annonce est en examen",
        body:
          `Votre annonce « ${t} » est en examen.\n\n` +
          `Notre IA effectue une vérification rapide (environ 5 à 10 minutes).\n` +
          `Elle est enregistrée dans Mes annonces et apparaîtra sur l’accueil après approbation.\n` +
          `Nous vous enverrons un message ici dès que l’examen sera terminé.`,
      },
      ht: {
        bellType: "moderation_pending",
        preview: "Anons ou a anba egzamen",
        body:
          `Anons ou a « ${t} » anba egzamen.\n\n` +
          `Sistèm AI nou an ap fè yon analiz rapid (apeprè 5 a 10 minit).\n` +
          `Li sove nan Anons mwen yo epi l ap parèt sou Accueil apre yo apwouve li.\n` +
          `N ap voye yon mesaj isit la lè egzamen an fini.`,
      },
      es: {
        bellType: "moderation_pending",
        preview: "Tu anuncio está en revisión",
        body:
          `Tu anuncio « ${t} » está en revisión.\n\n` +
          `Nuestra IA hace una revisión rápida (unos 5–10 minutos).\n` +
          `Está guardado en Mis anuncios y aparecerá en Inicio tras la aprobación.\n` +
          `Te escribiremos aquí cuando termine la revisión.`,
      },
    },
    // Uncertain AI result or technical AI failure. Never a rejection, never a penalty.
    manual_review: {
      en: {
        bellType: "moderation_manual_review",
        preview: "Your product is awaiting an additional review",
        body:
          `Your product “${t}” is awaiting an additional review. We will let you know when the review is complete.\n\n` +
          `The review is taking a little longer than usual. You do not need to submit it again.`,
      },
      fr: {
        bellType: "moderation_manual_review",
        preview: "Votre produit attend une vérification supplémentaire",
        body:
          `Votre produit « ${t} » attend une vérification supplémentaire. Nous vous informerons dès qu’elle sera terminée.\n\n` +
          `La vérification prend un peu plus de temps que prévu. Vous n’avez pas besoin de le soumettre à nouveau.`,
      },
      ht: {
        bellType: "moderation_manual_review",
        preview: "Pwodui ou a ap tann yon verifikasyon anplis",
        body:
          `Pwodui ou a « ${t} » ap tann yon verifikasyon anplis. N ap fè w konnen lè verifikasyon an fini.\n\n` +
          `Verifikasyon pwodui ou a ap pran yon ti tan. Ou pa bezwen soumèt li ankò.`,
      },
      es: {
        bellType: "moderation_manual_review",
        preview: "Tu producto espera una verificación adicional",
        body:
          `Tu producto « ${t} » espera una verificación adicional. Te avisaremos cuando termine.\n\n` +
          `La verificación tardará un poco más de lo normal. No necesitas enviarlo de nuevo.`,
      },
    },
    approved: {
      en: {
        bellType: "moderation_approved",
        preview: "Your listing was approved",
        body:
          `Your listing “${t}” was approved.\n\n` +
          `It is now public on Flexa Market Home and in search.`,
      },
      fr: {
        bellType: "moderation_approved",
        preview: "Votre annonce a été approuvée",
        body:
          `Votre annonce « ${t} » a été approuvée.\n\n` +
          `Elle est maintenant publique sur l’accueil Flexa Market et dans la recherche.`,
      },
      ht: {
        bellType: "moderation_approved",
        preview: "Anons ou a apwouve",
        body:
          `Anons ou a « ${t} » apwouve.\n\n` +
          `Kounye a li piblik sou Accueil Flexa Market ak nan rechèch.`,
      },
      es: {
        bellType: "moderation_approved",
        preview: "Tu anuncio fue aprobado",
        body:
          `Tu anuncio « ${t} » fue aprobado.\n\n` +
          `Ya es público en el Inicio de Flexa Market y en la búsqueda.`,
      },
    },
    rejected: {
      en: {
        bellType: "moderation_rejected",
        preview: "Your listing was not approved",
        body:
          `Your listing “${t}” was not approved.\n\n` +
          `Open My listings to edit and resubmit, or contact support if you need help.`,
      },
      fr: {
        bellType: "moderation_rejected",
        preview: "Votre annonce n’a pas été approuvée",
        body:
          `Votre annonce « ${t} » n’a pas été approuvée.\n\n` +
          `Ouvrez Mes annonces pour la modifier et la renvoyer, ou contactez le support.`,
      },
      ht: {
        bellType: "moderation_rejected",
        preview: "Anons ou a pa apwouve",
        body:
          `Anons ou a « ${t} » pa apwouve.\n\n` +
          `Louvri Anons mwen yo pou modifye epi voye ankò, oswa kontakte sipò.`,
      },
      es: {
        bellType: "moderation_rejected",
        preview: "Tu anuncio no fue aprobado",
        body:
          `Tu anuncio « ${t} » no fue aprobado.\n\n` +
          `Abre Mis anuncios para editarlo y reenviarlo, o contacta con soporte.`,
      },
    },
  };
  return messages[event][lang];
}

export async function ensureSystemNotificationsUserId(): Promise<number> {
  const [existing] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, SYSTEM_EMAIL))
    .limit(1);
  if (existing) return existing.id;

  const [created] = await db
    .insert(usersTable)
    .values({
      name: SYSTEM_NAME,
      email: SYSTEM_EMAIL,
      passwordHash: "system-notifications-no-login",
      isVerified: true,
      isTrusted: true,
      role: "system",
      avatar: "/flexa-logo-v2.png",
      country: "Haiti",
      notifyEmail: false,
      notifySms: false,
      notifyPush: false,
    } as any)
    .returning({ id: usersTable.id });
  return created.id;
}

async function ensureSystemConversation(userId: number, systemUserId: number): Promise<number> {
  const [existing] = await db
    .select({ id: conversationsTable.id })
    .from(conversationsTable)
    .where(and(
      eq(conversationsTable.buyerId, userId),
      eq(conversationsTable.sellerId, systemUserId),
      eq(conversationsTable.conversationType, SYSTEM_NOTIFICATIONS_TYPE),
    ))
    .limit(1);
  if (existing) return existing.id;

  const [conv] = await db
    .insert(conversationsTable)
    .values({
      listingId: null,
      buyerId: userId,
      sellerId: systemUserId,
      conversationType: SYSTEM_NOTIFICATIONS_TYPE,
    } as any)
    .returning({ id: conversationsTable.id });
  return conv.id;
}

export async function notifySellerListingModeration(input: {
  sellerId: number;
  listingId: number;
  listingTitle: string;
  event: ModerationEvent;
  /** Optional admin actor for bell notifications */
  actorId?: number | null;
  /** Extra reason line (reject) */
  reason?: string | null;
}): Promise<void> {
  if (!input.sellerId || !input.listingId) return;

  try {
    const [seller] = await db
      .select({ preferredLanguage: usersTable.preferredLanguage })
      .from(usersTable)
      .where(eq(usersTable.id, input.sellerId))
      .limit(1);
    const lang = normalizeLang(seller?.preferredLanguage);
    const copy = copyFor(input.event, lang, input.listingTitle);
    const body = input.reason && input.event === "rejected"
      ? `${copy.body}\n\n${String(input.reason).trim()}`
      : copy.body;

    // notifications.actor_id is NOT NULL: automated (AI) decisions are attributed to the
    // system user. Before this fix every AI-originated notice threw here and the seller
    // received neither the bell nor the Message System message.
    const systemUserId = await ensureSystemNotificationsUserId();
    await db.insert(notificationsTable).values({
      userId: input.sellerId,
      actorId: input.actorId ?? systemUserId,
      type: copy.bellType,
      listingId: input.listingId,
      message: body,
      isRead: false,
    } as any);

    const conversationId = await ensureSystemConversation(input.sellerId, systemUserId);
    await db.insert(messagesTable).values({
      conversationId,
      senderId: systemUserId,
      content: body,
      messageType: "text",
    });
    await db.update(conversationsTable).set({
      lastMessage: copy.preview.slice(0, 120),
      lastMessageAt: new Date(),
    }).where(eq(conversationsTable.id, conversationId));
  } catch (err) {
    logger.warn(
      { err, sellerId: input.sellerId, listingId: input.listingId, event: input.event },
      "listing moderation seller notify failed",
    );
  }
}
