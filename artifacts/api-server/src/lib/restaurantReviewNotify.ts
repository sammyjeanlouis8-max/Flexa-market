/**
 * Restaurant owner-facing review notices:
 * - Bell notification (Market notifications table)
 * - Official "Message System" conversation (Messages inbox)
 *
 * Covers identity verification and publication (go-live) review.
 * Localized from users.preferred_language (en | fr | ht | es).
 */
import { db, usersTable, notificationsTable, conversationsTable, messagesTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { logger } from "./logger";

const SYSTEM_EMAIL = "system-notifications@flexamarket.internal";
const SYSTEM_NAME = "Message System";
export const SYSTEM_NOTIFICATIONS_TYPE = "system_notifications";

type Lang = "en" | "fr" | "ht" | "es";
type ReviewKind = "identity" | "publication";
type ReviewEvent = "pending" | "approved" | "rejected";

function normalizeLang(raw: string | null | undefined): Lang {
  const code = String(raw || "en").toLowerCase().slice(0, 2);
  if (code === "fr" || code === "ht" || code === "es") return code;
  return "en";
}

function copyFor(
  kind: ReviewKind,
  event: ReviewEvent,
  lang: Lang,
  businessName: string,
): { bellType: string; preview: string; body: string } {
  const name = businessName.trim() || (
    lang === "fr" ? "votre restaurant"
      : lang === "ht" ? "restoran ou a"
        : lang === "es" ? "tu restaurante"
          : "your restaurant"
  );

  if (kind === "identity") {
    const messages: Record<ReviewEvent, Record<Lang, { preview: string; body: string; bellType: string }>> = {
      pending: {
        en: {
          bellType: "restaurant_identity_pending",
          preview: "Identity under review",
          body:
            `Identity for “${name}” is under review.\n\n` +
            `Flexa is examining your documents (about 5 minutes).\n` +
            `We will message you here when the review is complete.`,
        },
        fr: {
          bellType: "restaurant_identity_pending",
          preview: "Identité en examen",
          body:
            `L’identité de « ${name} » est en examen.\n\n` +
            `Flexa examine vos documents (environ 5 minutes).\n` +
            `Nous vous enverrons un message ici dès que l’examen sera terminé.`,
        },
        ht: {
          bellType: "restaurant_identity_pending",
          preview: "Idantite anba egzamen",
          body:
            `Idantite pou « ${name} » anba egzamen.\n\n` +
            `Flexa ap revize dokiman ou yo (apeprè 5 minit).\n` +
            `N ap voye yon mesaj isit la lè egzamen an fini.`,
        },
        es: {
          bellType: "restaurant_identity_pending",
          preview: "Identidad en revisión",
          body:
            `La identidad de « ${name} » está en revisión.\n\n` +
            `Flexa examina tus documentos (unos 5 minutos).\n` +
            `Te escribiremos aquí cuando termine la revisión.`,
        },
      },
      approved: {
        en: {
          bellType: "restaurant_identity_approved",
          preview: "Identity verified",
          body:
            `Identity for “${name}” was verified.\n\n` +
            `You can continue food safety and submit your restaurant for publication if ready.`,
        },
        fr: {
          bellType: "restaurant_identity_approved",
          preview: "Identité vérifiée",
          body:
            `L’identité de « ${name} » a été vérifiée.\n\n` +
            `Vous pouvez continuer la sécurité alimentaire et soumettre votre restaurant à la publication.`,
        },
        ht: {
          bellType: "restaurant_identity_approved",
          preview: "Idantite verifye",
          body:
            `Idantite pou « ${name} » verifye.\n\n` +
            `Ou ka kontinye sekirite manje epi soumèt restoran ou a pou piblikasyon si li pare.`,
        },
        es: {
          bellType: "restaurant_identity_approved",
          preview: "Identidad verificada",
          body:
            `La identidad de « ${name} » fue verificada.\n\n` +
            `Puedes continuar con seguridad alimentaria y enviar tu restaurante a publicación.`,
        },
      },
      rejected: {
        en: {
          bellType: "restaurant_identity_rejected",
          preview: "Identity not verified",
          body:
            `Identity for “${name}” was not verified.\n\n` +
            `Open Owner dashboard → Identity to resubmit clearer documents.`,
        },
        fr: {
          bellType: "restaurant_identity_rejected",
          preview: "Identité non vérifiée",
          body:
            `L’identité de « ${name} » n’a pas été vérifiée.\n\n` +
            `Ouvrez Tableau de bord → Identité pour renvoyer des documents plus clairs.`,
        },
        ht: {
          bellType: "restaurant_identity_rejected",
          preview: "Idantite pa verifye",
          body:
            `Idantite pou « ${name} » pa verifye.\n\n` +
            `Louvri Tablo pwopriyetè → Idantite pou voye dokiman pi klè.`,
        },
        es: {
          bellType: "restaurant_identity_rejected",
          preview: "Identidad no verificada",
          body:
            `La identidad de « ${name} » no fue verificada.\n\n` +
            `Abre Panel del propietario → Identidad para reenviar documentos más claros.`,
        },
      },
    };
    return messages[event][lang];
  }

  const messages: Record<ReviewEvent, Record<Lang, { preview: string; body: string; bellType: string }>> = {
    pending: {
      en: {
        bellType: "restaurant_publication_pending",
        preview: "Restaurant under review",
        body:
          `“${name}” is under review for public listing.\n\n` +
          `Automatic review takes about 5 minutes.\n` +
          `We will message you here when it is approved.`,
      },
      fr: {
        bellType: "restaurant_publication_pending",
        preview: "Restaurant en examen",
        body:
          `« ${name} » est en examen pour la publication.\n\n` +
          `La révision automatique dure environ 5 minutes.\n` +
          `Nous vous enverrons un message ici dès l’approbation.`,
      },
      ht: {
        bellType: "restaurant_publication_pending",
        preview: "Restoran anba egzamen",
        body:
          `« ${name} » anba egzamen pou piblikasyon.\n\n` +
          `Revizyon otomatik la pran apeprè 5 minit.\n` +
          `N ap voye yon mesaj isit la lè yo apwouve li.`,
      },
      es: {
        bellType: "restaurant_publication_pending",
        preview: "Restaurante en revisión",
        body:
          `« ${name} » está en revisión para publicación.\n\n` +
          `La revisión automática dura unos 5 minutos.\n` +
          `Te escribiremos aquí cuando sea aprobado.`,
      },
    },
    approved: {
      en: {
        bellType: "restaurant_publication_approved",
        preview: "Restaurant approved",
        body:
          `“${name}” was approved.\n\n` +
          `Your restaurant is now public on Flexa Restaurant.`,
      },
      fr: {
        bellType: "restaurant_publication_approved",
        preview: "Restaurant approuvé",
        body:
          `« ${name} » a été approuvé.\n\n` +
          `Votre restaurant est maintenant public sur Flexa Restaurant.`,
      },
      ht: {
        bellType: "restaurant_publication_approved",
        preview: "Restoran apwouve",
        body:
          `« ${name} » apwouve.\n\n` +
          `Kounye a restoran ou a piblik sou Flexa Restaurant.`,
      },
      es: {
        bellType: "restaurant_publication_approved",
        preview: "Restaurante aprobado",
        body:
          `« ${name} » fue aprobado.\n\n` +
          `Tu restaurante ya es público en Flexa Restaurant.`,
      },
    },
    rejected: {
      en: {
        bellType: "restaurant_publication_rejected",
        preview: "Restaurant not approved",
        body:
          `“${name}” was not approved.\n\n` +
          `Open the owner dashboard to fix issues and resubmit.`,
      },
      fr: {
        bellType: "restaurant_publication_rejected",
        preview: "Restaurant non approuvé",
        body:
          `« ${name} » n’a pas été approuvé.\n\n` +
          `Ouvrez le tableau de bord propriétaire pour corriger et renvoyer.`,
      },
      ht: {
        bellType: "restaurant_publication_rejected",
        preview: "Restoran pa apwouve",
        body:
          `« ${name} » pa apwouve.\n\n` +
          `Louvri tablo pwopriyetè a pou korije epi voye ankò.`,
      },
      es: {
        bellType: "restaurant_publication_rejected",
        preview: "Restaurante no aprobado",
        body:
          `« ${name} » no fue aprobado.\n\n` +
          `Abre el panel del propietario para corregir y reenviar.`,
      },
    },
  };
  return messages[event][lang];
}

async function ensureSystemNotificationsUserId(): Promise<number> {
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

export async function notifyRestaurantReview(input: {
  ownerId: number;
  restaurantId: number;
  businessName: string;
  kind: ReviewKind;
  event: ReviewEvent;
  actorId?: number | null;
  reason?: string | null;
}): Promise<void> {
  if (!input.ownerId || !input.restaurantId) return;

  try {
    const [owner] = await db
      .select({ preferredLanguage: usersTable.preferredLanguage })
      .from(usersTable)
      .where(eq(usersTable.id, input.ownerId))
      .limit(1);
    const lang = normalizeLang(owner?.preferredLanguage);
    const copy = copyFor(input.kind, input.event, lang, input.businessName);
    const body = input.reason && input.event === "rejected"
      ? `${copy.body}\n\n${String(input.reason).trim()}`
      : copy.body;

    await db.insert(notificationsTable).values({
      userId: input.ownerId,
      actorId: input.actorId ?? null,
      type: copy.bellType,
      listingId: null,
      message: body,
      isRead: false,
    } as any);

    const systemUserId = await ensureSystemNotificationsUserId();
    const conversationId = await ensureSystemConversation(input.ownerId, systemUserId);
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
      {
        err,
        ownerId: input.ownerId,
        restaurantId: input.restaurantId,
        kind: input.kind,
        event: input.event,
      },
      "restaurant review Message System notify failed",
    );
  }
}
