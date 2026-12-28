import { sendPushToUser } from "./push";
import { sendExpoPushToUser } from "./expo-push";
/**
 * Seller-facing listing moderation notices:
 * - Bell notification
 * - Official "Message System" conversation (Messages inbox)
 *
 * Localized from users.preferred_language (en | fr | ht | es).
 */
import {
  db,
  listingsTable,
  usersTable,
  notificationsTable,
  conversationsTable,
  messagesTable,
} from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { logger } from "./logger";

const SYSTEM_EMAIL = "system-notifications@flexamarket.internal";
const SYSTEM_NAME = "Message System";
export const SYSTEM_NOTIFICATIONS_TYPE = "system_notifications";

type Lang = "en" | "fr" | "ht" | "es";
type ModerationEvent = "pending" | "approved" | "rejected";

function normalizeLang(raw: string | null | undefined): Lang {
  const code = String(raw || "en")
    .toLowerCase()
    .slice(0, 2);
  if (code === "fr" || code === "ht" || code === "es") return code;
  return "en";
}

function copyFor(
  event: ModerationEvent,
  lang: Lang,
  title: string,
): { bellType: string; preview: string; body: string } {
  const t =
    title.trim() ||
    (lang === "fr"
      ? "votre annonce"
      : lang === "ht"
        ? "anons ou a"
        : lang === "es"
          ? "tu anuncio"
          : "your listing");
  const messages: Record<
    ModerationEvent,
    Record<Lang, { preview: string; body: string; bellType: string }>
  > = {
    pending: {
      ht: {
        bellType: "moderation_pending",
        preview: "Pwodwi ou a anba egzamen",
        body: `Felisitasyon! Nou resevwa pwodwi ou a, « ${t} ». N ap verifye enfòmasyon yo. Nou prevwa voye rezilta a ba ou nan mwens pase 24 èdtan.`,
      },
      en: {
        bellType: "moderation_pending",
        preview: "Your product is under review",
        body: `Congratulations! We received “${t}”. We’re reviewing the details and expect to send you the result in less than 24 hours.`,
      },
      fr: {
        bellType: "moderation_pending",
        preview: "Votre annonce est en examen",
        body: `Félicitations ! Nous avons reçu « ${t} ». Nous vérifions les informations et prévoyons de vous communiquer le résultat dans moins de 24 heures.`,
      },
      es: {
        bellType: "moderation_pending",
        preview: "Tu producto está en revisión",
        body: `¡Felicidades! Recibimos «${t}». Estamos revisando los detalles y esperamos comunicarte el resultado en menos de 24 horas.`,
      },
    },
    approved: {
      ht: {
        bellType: "moderation_approved",
        preview: "Pwodwi ou a apwouve avèk siksè",
        body: `Felisitasyon! Nou apwouve « ${t} » sou Flexa Market. Ou ka wè li nan seksyon Pwodwi mwen yo.`,
      },
      en: {
        bellType: "moderation_approved",
        preview: "Your product was approved",
        body: `Congratulations! We approved “${t}” on Flexa Market. You can find it in My listings.`,
      },
      fr: {
        bellType: "moderation_approved",
        preview: "Votre produit a été approuvé",
        body: `Félicitations ! Nous avons approuvé « ${t} » sur Flexa Market. Retrouvez-le dans Mes annonces.`,
      },
      es: {
        bellType: "moderation_approved",
        preview: "Tu producto ha sido aprobado",
        body: `¡Felicidades! Aprobamos «${t}» en Flexa Market. Puedes verlo en Mis anuncios.`,
      },
    },
    rejected: {
      ht: {
        bellType: "moderation_rejected",
        preview: "Nou rejte anons ou a",
        body: "Si gen yon erè nan anons lan, korije l epi soumèt li ankò. Si w panse desizyon an pa kòrèk, kontakte sipò Flexa.",
      },
      en: {
        bellType: "moderation_rejected",
        preview: "Listing rejected",
        body: "If the listing is inaccurate, correct it and resubmit. If you think this decision is wrong, contact Flexa support.",
      },
      fr: {
        bellType: "moderation_rejected",
        preview: "Annonce refusée",
        body: "En cas d’erreur dans l’annonce, corrigez-la et soumettez-la à nouveau. Pour contester cette décision, contactez l’assistance Flexa.",
      },
      es: {
        bellType: "moderation_rejected",
        preview: "Anuncio rechazado",
        body: "Si el anuncio contiene un error, corrígelo y vuelve a enviarlo. Si no estás de acuerdo, contacta con el soporte de Flexa.",
      },
    },
  };
  return messages[event][lang];
}

const categories: Record<string, Record<Lang, string>> = {
  weapons: {
    ht: "zam oswa minisyon",
    en: "weapons or ammunition",
    fr: "armes ou munitions",
    es: "armas o municiones",
  },
  drugs: { ht: "dwòg", en: "drugs", fr: "drogues", es: "drogas" },
  animals: {
    ht: "vant bèt",
    en: "animal sales",
    fr: "vente d’animaux",
    es: "venta de animales",
  },
  sexual: {
    ht: "kontni seksyèl eksplisit",
    en: "explicit sexual content",
    fr: "contenu sexuel explicite",
    es: "contenido sexual explícito",
  },
  violence: { ht: "vyolans", en: "violence", fr: "violence", es: "violencia" },
  hate: {
    ht: "pwopagann rayisman",
    en: "hate speech",
    fr: "discours haineux",
    es: "discurso de odio",
  },
  counterfeit: {
    ht: "pwodwi kontrefè oswa kopi san otorizasyon",
    en: "counterfeit goods or unauthorized replicas",
    fr: "contrefaçons ou copies non autorisées",
    es: "falsificaciones o réplicas no autorizadas",
  },
  stolen: {
    ht: "machandiz yo sispèk ki vòlè",
    en: "suspected stolen goods",
    fr: "biens potentiellement volés",
    es: "artículos posiblemente robados",
  },
};
export function rejectionDetail(
  lang: Lang,
  code?: string | null,
  flags: string[] = [],
  reason?: string | null,
) {
  const key = [
    String(code || "")
      .toLowerCase()
      .replace(/^prohibited_/, ""),
    ...flags,
  ].find((k) => Object.hasOwn(categories, k));
  const topic = key && categories[key]?.[lang];
  if (topic)
    return {
      ht: `Nou detekte kontni ki ka vyole règ Flexa sou ${topic}.`,
      en: `We detected content that may violate Flexa’s policy on ${topic}.`,
      fr: `Le contenu semble enfreindre les règles de Flexa concernant les éléments suivants : ${topic}.`,
      es: `El contenido podría infringir las normas de Flexa sobre ${topic}.`,
    }[lang];
  const detail = reason?.replace(/\s+/g, " ").trim().slice(0, 450);
  if (
    detail &&
    !/^(Rejected by AI rapid review|Detected high-risk content|PROHIBITED_|internal|error:|https?:)/i.test(
      detail,
    )
  )
    return detail;
  return {
    ht: "Rezon egzak la poko disponib. Kontakte sipò pou mande yon verifikasyon.",
    en: "The specific reason is unavailable. Contact support to request a review.",
    fr: "Le motif précis est indisponible. Demandez une vérification à l’assistance.",
    es: "El motivo exacto no está disponible. Solicita una revisión al equipo de soporte.",
  }[lang];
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
    .onConflictDoNothing()
    .returning({ id: usersTable.id });
  if (created) return created.id;
  const [winner] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, SYSTEM_EMAIL))
    .limit(1);
  if (!winner) throw Error("System account unavailable");
  return winner.id;
}

async function ensureSystemConversation(
  userId: number,
  systemUserId: number,
): Promise<number> {
  const [existing] = await db
    .select({ id: conversationsTable.id })
    .from(conversationsTable)
    .where(
      and(
        eq(conversationsTable.buyerId, userId),
        eq(conversationsTable.sellerId, systemUserId),
        eq(conversationsTable.conversationType, SYSTEM_NOTIFICATIONS_TYPE),
      ),
    )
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
  listingId: number | null;
  code?: string | null;
  flags?: string[];
  listingTitle: string;
  event: ModerationEvent;
  /** Optional admin actor for bell notifications */
  actorId?: number | null;
  /** Extra reason line (reject) */
  reason?: string | null;
}): Promise<void> {
  if (!input.sellerId || (!input.listingId && input.event !== "rejected"))
    return;

  try {
    const [seller] = await db
      .select({
        preferredLanguage: usersTable.preferredLanguage,
        notifyPush: usersTable.notifyPush,
      })
      .from(usersTable)
      .where(eq(usersTable.id, input.sellerId))
      .limit(1);
    if (!seller) return;
    const [current] = input.listingId
      ? await db
          .select({
            status: listingsTable.moderationStatus,
            images: listingsTable.images,
            flags: listingsTable.moderationFlags,
            code: listingsTable.rejectionCode,
          })
          .from(listingsTable)
          .where(
            and(
              eq(listingsTable.id, input.listingId),
              eq(listingsTable.sellerId, input.sellerId),
            ),
          )
          .limit(1)
      : [
          {
            status: "rejected",
            images: [],
            code: input.code,
            flags: input.flags,
          },
        ];
    if (!current || current.status !== input.event) return;
    const lang = normalizeLang(seller?.preferredLanguage);
    const copy = copyFor(input.event, lang, input.listingTitle);
    const detail =
      input.actorId && input.reason?.trim()
        ? input.reason.trim().slice(0, 500)
        : rejectionDetail(
            lang,
            input.code ?? current.code,
            input.flags ?? current.flags ?? [],
            input.reason,
          );
    const title = input.listingTitle.trim().replace(/\s+/g, " ").slice(0, 80);
    const body =
      input.event === "rejected"
        ? `${copy.preview} · « ${title} »\n\n${detail}\n\n${copy.body}`
        : copy.body;
    const systemUserId = await ensureSystemNotificationsUserId();
    const [notice] = await db
      .insert(notificationsTable)
      .values({
        userId: input.sellerId,
        actorId: input.actorId ?? systemUserId,
        type: copy.bellType,
        listingId: input.listingId,
        message: body,
        isRead: false,
      } as any)
      .returning({ id: notificationsTable.id });

    let chatId: number | undefined;
    try {
      const conversationId = await ensureSystemConversation(
        input.sellerId,
        systemUserId,
      );
      const photo = Array.isArray(current.images) ? current.images[0] : null;
      const showImage =
        input.event === "approved" &&
        typeof photo === "string" &&
        /^(https:\/\/|\/(?!\/))/.test(photo);
      await db.insert(messagesTable).values([
        ...(showImage
          ? [
              {
                conversationId,
                senderId: systemUserId,
                content: "",
                imageUrl: photo,
                mediaUrl: photo,
                messageType: "image",
              },
            ]
          : []),
        {
          conversationId,
          senderId: systemUserId,
          content: body,
          messageType: "text",
        },
      ]);
      chatId = conversationId;
      await db
        .update(conversationsTable)
        .set({
          lastMessage: copy.preview.slice(0, 120),
          lastMessageAt: new Date(),
        })
        .where(eq(conversationsTable.id, conversationId));
    } catch (err) {
      logger.warn(
        { err, listingId: input.listingId },
        "Could not save moderation chat message",
      );
    }
    if (seller.notifyPush === false) return;
    const url = chatId ? "/messages/" + chatId : "/my-listings";
    const push = {
      title: copy.preview,
      body: (input.event === "rejected"
        ? `« ${title} » · ${detail}`
        : copy.body
      ).slice(0, 200),
    };
    const results = await Promise.allSettled([
      sendPushToUser(input.sellerId, {
        ...push,
        url,
        tag: copy.bellType + "-" + input.listingId,
      }),
      sendExpoPushToUser(input.sellerId, {
        ...push,
        sound: "default",
        priority: "high",
        data: {
          url,
          ...(chatId ? { screen: "chat", conversationId: chatId } : {}),
          type: copy.bellType,
          listingId: input.listingId,
          notificationId: notice?.id,
        },
      }),
    ]);
    for (const result of results)
      if (result.status === "rejected")
        logger.warn(
          { err: result.reason, listingId: input.listingId },
          "Moderation push failed",
        );
  } catch (err) {
    logger.warn(
      {
        err,
        sellerId: input.sellerId,
        listingId: input.listingId,
        event: input.event,
      },
      "listing moderation seller notify failed",
    );
  }
}
