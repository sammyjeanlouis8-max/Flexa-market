import { Router } from "express";
import {
  db,
  transactionsTable,
  conversationsTable,
  messagesTable,
  usersTable,
  listingsTable,
  notificationsTable,
  restaurantsTable,
  beautyBusinessesTable,
  beautyAppointmentsTable,
  servicesBusinessesTable,
  servicesBookingsTable,
  servicesOfferingsTable,
  autopartsListingsTable,
  autopartsStoresTable,
} from "@workspace/db";
import { eq, and, or, desc, ne, sql, inArray, count } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { requireAuth, requireNotRestricted } from "../middlewares/auth";
import { CreateConversationBody } from "@workspace/api-zod";
import { sendPushToUser } from "../lib/push";
import { sendExpoPushToUser } from "../lib/expo-push";
import { emitNewMessage, emitConvUpdate, emitAudioListened, emitMsgDeleted } from "../lib/socketServer";
import { publicDisplayName } from "../lib/publicDisplayName";
import { resolveConversationInboxTitle } from "../lib/conversationSourceLabels";
import { autopartsSourceLabel } from "../lib/autopartsChatCard";
import { BEAUTY_SOURCE_LABEL } from "../lib/beautyChatCard";
import {
  MARKET_CARD_MESSAGE_TYPE,
  buildMarketCardPayload,
  marketCardClientMessageId,
  marketCardPreview,
  serializeMarketCard,
} from "../lib/marketChatCard";
import {
  customerIdentityRequiredPayload,
  evaluateCustomerHomeServiceAccess,
  isHomeServiceLocation,
} from "../lib/customerHomeServiceAccess";
import { z } from "zod";

const SITE_BASE_URL = process.env["PUBLIC_BASE_URL"] ?? "https://flexamarket.com";

const router = Router();

const SendMessageBody = z.object({
  content: z.string().default(""),
  messageType: z.enum(["text", "image", "video", "audio"]).default("text"),
  mediaUrl: z.string().optional(),
  imageUrl: z.string().optional(),
  clientMessageId: z.string().trim().min(1).max(64).optional(),
  replyToMessageId: z.number().int().positive().optional(),
});

    // The API starts listening before the full startup migration chain finishes.
    // Ensure the message columns used by voice playback and soft-delete exist
    // before a conversation request runs, so the first mobile fetch cannot fail
    // with "column does not exist" during a deploy or cold start.
    let messageSchemaReady: Promise<void> | null = null;
    function ensureMessageSchema(): Promise<void> {
    if (!messageSchemaReady) {
      messageSchemaReady = (async () => {
        await db.execute(sql.raw(
          "ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_listened boolean NOT NULL DEFAULT false",
        ));
        await db.execute(sql.raw(
          "ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false",
        ));
        await db.execute(sql.raw(
          "ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_at timestamptz",
        ));
        await db.execute(sql.raw(
          "ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_message_id text",
        ));
        await db.execute(sql.raw(
          "ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_message_id integer",
        ));
        await db.execute(sql.raw(
          `CREATE UNIQUE INDEX IF NOT EXISTS messages_client_msg_uidx
            ON messages (conversation_id, sender_id, client_message_id)
            WHERE client_message_id IS NOT NULL`,
        ));
      })().catch((error) => {
        // Allow the next request to retry if the database was still waking up.
        messageSchemaReady = null;
        throw error;
      });
    }
    return messageSchemaReady;
    }

    router.get("/conversations/unread-count", requireAuth, async (req, res): Promise<void> => {
  const myConvs = db.select({ id: conversationsTable.id }).from(conversationsTable)
    .where(or(eq(conversationsTable.buyerId, req.userId!), eq(conversationsTable.sellerId, req.userId!)));

  const [row] = await db.select({ count: sql<number>`count(*)::int` })
    .from(messagesTable)
    .where(and(
      inArray(messagesTable.conversationId, myConvs),
      eq(messagesTable.isRead, false),
      eq(messagesTable.isDeleted, false),
      ne(messagesTable.senderId, req.userId!),
    ));

  res.json({ count: row?.count ?? 0 });
});

router.get("/conversations", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;

  const buyerUser = alias(usersTable, "buyer_user");
  const sellerUser = alias(usersTable, "seller_user");

  const unreadSubquery = db.select({
    conversationId: messagesTable.conversationId,
    unreadCount: count().as("unread_count"),
  })
    .from(messagesTable)
    .innerJoin(conversationsTable, and(
      eq(messagesTable.conversationId, conversationsTable.id),
      or(eq(conversationsTable.buyerId, userId), eq(conversationsTable.sellerId, userId)),
    ))
    .where(and(
      eq(messagesTable.isRead, false),
      eq(messagesTable.isDeleted, false),
      ne(messagesTable.senderId, userId),
    ))
    .groupBy(messagesTable.conversationId)
    .as("unread_counts");

  const rows = await db
    .select({
      conv: conversationsTable,
      listing: {
        title: listingsTable.title,
        images: listingsTable.images,
        price: listingsTable.price,
        status: listingsTable.status,
        boostImageUrl: listingsTable.boostImageUrl,
      },
      restaurant: {
        id: restaurantsTable.id,
        name: restaurantsTable.name,
        logoUrl: restaurantsTable.logoUrl,
        coverUrl: restaurantsTable.coverUrl,
      },
      beauty: {
        id: beautyBusinessesTable.id,
        name: beautyBusinessesTable.name,
        logoUrl: beautyBusinessesTable.logoUrl,
        coverUrl: beautyBusinessesTable.coverUrl,
      },
      services: {
        id: servicesBusinessesTable.id,
        name: servicesBusinessesTable.name,
        logoUrl: servicesBusinessesTable.logoUrl,
        coverUrl: servicesBusinessesTable.coverUrl,
      },
      autopartsListing: {
        id: autopartsListingsTable.id,
        title: autopartsListingsTable.title,
        photos: autopartsListingsTable.photos,
        priceMinor: autopartsListingsTable.priceMinor,
        currency: autopartsListingsTable.currency,
      },
      autopartsStore: {
        id: autopartsStoresTable.id,
        name: autopartsStoresTable.name,
        logoUrl: autopartsStoresTable.logoUrl,
      },
      buyer: {
        id: buyerUser.id,
        name: buyerUser.name,
        avatar: buyerUser.avatar,
        isAdmin: buyerUser.isAdmin,
        isSuperAdmin: buyerUser.isSuperAdmin,
        isVerified: buyerUser.isVerified,
      },
      seller: {
        id: sellerUser.id,
        name: sellerUser.name,
        avatar: sellerUser.avatar,
        isAdmin: sellerUser.isAdmin,
        isSuperAdmin: sellerUser.isSuperAdmin,
        isVerified: sellerUser.isVerified,
      },
      unreadCount: unreadSubquery.unreadCount,
    })
    .from(conversationsTable)
    .leftJoin(listingsTable, eq(conversationsTable.listingId, listingsTable.id))
    .leftJoin(restaurantsTable, eq(conversationsTable.restaurantId, restaurantsTable.id))
    .leftJoin(beautyBusinessesTable, eq(conversationsTable.beautyBusinessId, beautyBusinessesTable.id))
    .leftJoin(servicesBusinessesTable, eq(conversationsTable.servicesBusinessId, servicesBusinessesTable.id))
    .leftJoin(autopartsListingsTable, eq(conversationsTable.autopartsListingId, autopartsListingsTable.id))
    .leftJoin(autopartsStoresTable, eq(conversationsTable.autopartsStoreId, autopartsStoresTable.id))
    .leftJoin(buyerUser, eq(conversationsTable.buyerId, buyerUser.id))
    .leftJoin(sellerUser, eq(conversationsTable.sellerId, sellerUser.id))
    .leftJoin(unreadSubquery, eq(conversationsTable.id, unreadSubquery.conversationId))
    .where(or(eq(conversationsTable.buyerId, userId), eq(conversationsTable.sellerId, userId)))
    .orderBy(desc(conversationsTable.lastMessageAt));

  const result = rows.map((r) => {
    const isBuyer = r.conv.buyerId === userId;
    const otherUserId = isBuyer ? r.conv.sellerId : r.conv.buyerId;
    const otherUser = isBuyer ? r.seller : r.buyer;
    const isSystemNotifications = r.conv.conversationType === "system_notifications";
    const isRestaurant = r.conv.conversationType === "restaurant" || r.conv.restaurantId != null;
    const isBeauty = r.conv.conversationType === "beauty" || r.conv.beautyBusinessId != null;
    const isServices = r.conv.conversationType === "services" || r.conv.servicesBusinessId != null;
    const isDigitalServices =
      r.conv.conversationType === "services_digital"
      || r.conv.conversationType === "digital-services"
      || r.conv.conversationType === "digital";
    const isAutoparts =
      r.conv.conversationType === "autoparts"
      || r.conv.conversationType === "auto-parts"
      || r.conv.autopartsListingId != null;
    const conversationType =
      r.conv.conversationType
      || (isRestaurant
        ? "restaurant"
        : isBeauty
          ? "beauty"
          : isServices
            ? "services"
            : isDigitalServices
              ? "services_digital"
              : isAutoparts
                ? "autoparts"
                : "listing");
    const autopartsPhotos = Array.isArray(r.autopartsListing?.photos)
      ? (r.autopartsListing!.photos as string[])
      : [];
    const inbox = resolveConversationInboxTitle({
      conversationType,
      listingTitle: r.listing?.title,
      restaurantName: r.restaurant?.name,
      beautyName: r.beauty?.name,
      servicesName: r.services?.name,
      digitalTitle: isDigitalServices ? (r.conv.lastMessage || "Digital Services") : null,
      autopartsTitle: r.autopartsListing?.title ?? r.autopartsStore?.name,
    });
    const listingImage = isRestaurant
      ? (r.restaurant?.logoUrl ?? r.restaurant?.coverUrl ?? null)
      : isBeauty
        ? (r.beauty?.logoUrl ?? r.beauty?.coverUrl ?? null)
        : isServices
          ? (r.services?.logoUrl ?? r.services?.coverUrl ?? null)
          : isDigitalServices
            ? (otherUser?.avatar ?? null)
            : isAutoparts
              ? (autopartsPhotos[0] ?? r.autopartsStore?.logoUrl ?? null)
              : (r.listing?.images?.[0] ?? r.listing?.boostImageUrl ?? null);
    return {
      id: r.conv.id,
      listingId: r.conv.listingId,
      listingTitle: inbox.title,
      sourceLabel: inbox.sourceLabel,
      listingImage,
      restaurantId: r.conv.restaurantId ?? null,
      beautyBusinessId: r.conv.beautyBusinessId ?? null,
      servicesBusinessId: r.conv.servicesBusinessId ?? null,
      autopartsListingId: r.conv.autopartsListingId ?? null,
      autopartsStoreId: r.conv.autopartsStoreId ?? null,
      listingPrice: isAutoparts
        ? (r.autopartsListing?.priceMinor != null
            ? Number(r.autopartsListing.priceMinor) / 100
            : 0)
        : (r.listing?.price ?? 0),
      listingIsVideoOnly: r.listing?.status === "hidden",
      otherUserId,
      otherUserName: isSystemNotifications
        ? "Message System"
        : publicDisplayName(otherUser?.name),
      otherUserAvatar: isSystemNotifications
        ? (otherUser?.avatar || "/flexa-logo-v2.png")
        : (otherUser?.avatar ?? null),
      otherUserIsVerified: isSystemNotifications ? true : !!otherUser?.isVerified,
      conversationType,
      /** Role of the current user in this conversation — drives Buyers/Sellers inbox tabs. */
      myRole: (isBuyer ? "buyer" : "seller") as "buyer" | "seller",
      lastMessage: r.conv.lastMessage ?? null,
      lastMessageAt: r.conv.lastMessageAt?.toISOString() ?? null,
      unreadCount: Number(r.unreadCount ?? 0),
    };
  });

  // Keep official System Notifications near the top of the inbox.
  result.sort((a, b) => {
    const aSys = a.conversationType === "system_notifications" ? 1 : 0;
    const bSys = b.conversationType === "system_notifications" ? 1 : 0;
    if (aSys !== bSys) return bSys - aSys;
    const aTime = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
    const bTime = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
    return bTime - aTime;
  });

  res.json(result);
});

router.post("/conversations", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const parsed = CreateConversationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const { listingId, sellerId } = parsed.data;

  const [listingOwner] = await db
    .select({ sellerId: listingsTable.sellerId })
    .from(listingsTable)
    .where(eq(listingsTable.id, listingId))
    .limit(1);
  if (!listingOwner?.sellerId) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  if (Number(listingOwner.sellerId) !== Number(sellerId)) {
    res.status(400).json({ error: "Seller does not own this listing" });
    return;
  }

  const sellerView = Number(req.userId) === Number(sellerId);
  let buyerId = req.userId!;
  if (sellerView) {
    // Resolve the recipient from the paid order, never from a client-supplied buyer ID.
    const orderId = req.body?.orderId;
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: "Cannot chat with yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
      return;
    }
    const [order] = await db.select({ buyer: transactionsTable.userId, seller: transactionsTable.sellerUserId })
      .from(transactionsTable).where(and(
        eq(transactionsTable.id, orderId),
        eq(transactionsTable.listingId, listingId),
        eq(transactionsTable.type, "purchase"),
        eq(transactionsTable.paymentStatus, "completed"),
        or(eq(transactionsTable.deliveryType, "pickup"), eq(transactionsTable.deliveryMethod, "pickup")),
      )).limit(1);
    if (!order || order.buyer === sellerId || (order.seller != null && order.seller !== sellerId)) {
      res.status(403).json({ error: "Pickup order unavailable" });
      return;
    }
    buyerId = order.buyer;
  }
  const otherUserId = sellerView ? buyerId : sellerId;

  const [existing] = await db.select().from(conversationsTable)
    .where(sql`${conversationsTable.listingId} = ${listingId} AND ${conversationsTable.buyerId} = ${buyerId} AND ${conversationsTable.sellerId} = ${sellerId}`);

  const listingPreview = (listing: typeof listingsTable.$inferSelect | undefined) => {
    const isVideoOnly = listing?.status === "hidden";
    const listingImage = listing?.images?.[0]
      ?? listing?.boostImageUrl
      ?? null;
    return {
      listingTitle: listing?.title ?? "",
      listingImage,
      listingPrice: listing?.price ?? 0,
      listingIsVideoOnly: isVideoOnly,
    };
  };

  /** Seed durable market listing card once per listing conversation (buyer + seller). */
  const ensureMarketCard = async (
    conversationId: number,
    listing: typeof listingsTable.$inferSelect,
    sellerName: string | null,
  ): Promise<{ cardInserted: boolean; preview: string | null }> => {
    const image =
      listing.images?.[0] ?? listing.boostImageUrl ?? null;
    const card = buildMarketCardPayload({
      listingId: listing.id,
      title: listing.title,
      image,
      price: Number(listing.price) || 0,
      currency: listing.currency,
      condition: listing.condition,
      city: listing.city,
      sellerName,
    });
    const cardContent = serializeMarketCard(card);
    const preview = marketCardPreview(card);
    const clientMessageId = marketCardClientMessageId(listing.id);

    const [existingCard] = await db
      .select({ id: messagesTable.id })
      .from(messagesTable)
      .where(
        and(
          eq(messagesTable.conversationId, conversationId),
          eq(messagesTable.isDeleted, false),
          sql`(
            ${messagesTable.clientMessageId} = ${clientMessageId}
            OR (
              ${messagesTable.messageType} = ${MARKET_CARD_MESSAGE_TYPE}
              AND ${messagesTable.content} ILIKE ${`%"listingId":${listing.id}%`}
            )
          )`,
        ),
      )
      .limit(1);

    if (existingCard) {
      return { cardInserted: false, preview: null };
    }

    await db.insert(messagesTable).values({
      conversationId,
      senderId: req.userId!,
      content: cardContent,
      messageType: MARKET_CARD_MESSAGE_TYPE,
      imageUrl: image,
      clientMessageId,
      isRead: false,
    } as any);

    await db
      .update(conversationsTable)
      .set({ lastMessage: preview, lastMessageAt: new Date() })
      .where(eq(conversationsTable.id, conversationId));

    return { cardInserted: true, preview };
  };

  if (existing) {
    const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, existing.listingId!));
    const [otherUser] = await db.select().from(usersTable).where(eq(usersTable.id, otherUserId));
    let lastMessage = existing.lastMessage ?? null;
    let lastMessageAt = existing.lastMessageAt?.toISOString() ?? null;
    let cardInserted = false;
    if (listing) {
      const seeded = await ensureMarketCard(
        existing.id,
        listing,
        sellerView ? null : publicDisplayName(otherUser?.name, ""),
      );
      cardInserted = seeded.cardInserted;
      if (seeded.cardInserted && seeded.preview) {
        lastMessage = seeded.preview;
        lastMessageAt = new Date().toISOString();
      }
    }
    res.json({
      id: existing.id, listingId: existing.listingId, ...listingPreview(listing),
      otherUserId, otherUserName: publicDisplayName(otherUser?.name, ""), otherUserAvatar: otherUser?.avatar ?? null,
      lastMessage, lastMessageAt, unreadCount: 0,
      cardInserted,
    });
    return;
  }

  const [conv] = await db.insert(conversationsTable).values({ listingId, buyerId, sellerId }).returning();
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId));
  const [otherUser] = await db.select().from(usersTable).where(eq(usersTable.id, otherUserId));
  let lastMessage: string | null = null;
  let lastMessageAt: string | null = null;
  if (listing) {
    const seeded = await ensureMarketCard(
      conv.id,
      listing,
      sellerView ? null : publicDisplayName(otherUser?.name, ""),
    );
    if (seeded.cardInserted && seeded.preview) {
      lastMessage = seeded.preview;
      lastMessageAt = new Date().toISOString();
    }
  }
  res.json({
    id: conv.id, listingId: conv.listingId, ...listingPreview(listing),
    otherUserId, otherUserName: publicDisplayName(otherUser?.name, ""), otherUserAvatar: otherUser?.avatar ?? null,
    lastMessage, lastMessageAt, unreadCount: 0,
    cardInserted: !!lastMessage,
  });
});

router.get("/conversations/:id/messages", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, id));
  if (!conv) { res.status(404).json({ error: "Not found" }); return; }
  if (conv.buyerId !== req.userId && conv.sellerId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }
  if (Number(conv.buyerId) === Number(conv.sellerId)) {
    res.status(400).json({ error: "Cannot send messages in a self-conversation", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }

  const rows = await db.select().from(messagesTable)
    .leftJoin(usersTable, eq(messagesTable.senderId, usersTable.id))
    .where(eq(messagesTable.conversationId, id))
    .orderBy(desc(messagesTable.createdAt));

  const messages = rows.map(r => {
    const senderIsAdmin = !!(r.users?.isAdmin || r.users?.isSuperAdmin);
    const deleted = !!(r.messages as any).isDeleted;
    return {
      id: r.messages.id, conversationId: r.messages.conversationId, senderId: r.messages.senderId,
      senderName: publicDisplayName(r.users?.name),
      senderAvatar: r.users?.avatar ?? null,
      senderIsAdmin,
      content: deleted ? "" : r.messages.content,
      messageType: r.messages.messageType ?? "text",
      mediaUrl: deleted ? null : (r.messages.mediaUrl ?? null),
      imageUrl: deleted ? null : (r.messages.imageUrl ?? null),
      isRead: r.messages.isRead,
      isListened: r.messages.isListened,
      isDeleted: deleted,
      clientMessageId: (r.messages as any).clientMessageId ?? null,
      replyToMessageId: (r.messages as any).replyToMessageId ?? null,
      createdAt: r.messages.createdAt.toISOString(),
    };
  }).reverse();

  await db.update(messagesTable).set({ isRead: true })
    .where(and(
      eq(messagesTable.conversationId, id),
      eq(messagesTable.isRead, false),
      ne(messagesTable.senderId, req.userId!),
    ));

  res.json(messages);
});

router.post("/conversations/:id/messages", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, id));
  if (!conv) { res.status(404).json({ error: "Not found" }); return; }
  if (conv.buyerId !== req.userId && conv.sellerId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }
  // Official notifications are generated by server-side notification services only.
  if (conv.conversationType === "system_notifications") {
    res.status(403).json({ error: "Official notifications are read-only", code: "SYSTEM_NOTIFICATIONS_READ_ONLY" });
    return;
  }
  if (Number(conv.buyerId) === Number(conv.sellerId)) {
    res.status(400).json({ error: "Cannot send messages in a self-conversation", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }

  const blocked = await db.execute(sql`SELECT 1 FROM user_blocks WHERE
    (blocker_id = ${conv.buyerId} AND blocked_id = ${conv.sellerId}) OR
    (blocker_id = ${conv.sellerId} AND blocked_id = ${conv.buyerId}) LIMIT 1`);
  if (blocked.rows.length) { res.status(403).json({ error: "Messaging unavailable" }); return; }

  // Buyer cannot message on home-service threads without approved identity.
  // Sellers / providers are never blocked by this customer gate.
  const isServicesConv = conv.conversationType === "services" || conv.servicesBusinessId != null;
  const isBeautyConv = conv.conversationType === "beauty" || conv.beautyBusinessId != null;
  if (
    (isServicesConv || isBeautyConv)
    && Number(conv.buyerId) === Number(req.userId)
  ) {
    const selectedLocation = req.body?.serviceLocation != null ? String(req.body.serviceLocation) : null;
    let homeContext = isHomeServiceLocation(selectedLocation);

    if (!homeContext && isServicesConv && conv.servicesBusinessId) {
      const [homeBooking] = await db.select({ id: servicesBookingsTable.id })
        .from(servicesBookingsTable)
        .where(and(
          eq(servicesBookingsTable.businessId, conv.servicesBusinessId),
          eq(servicesBookingsTable.customerId, req.userId!),
          sql`lower(${servicesBookingsTable.serviceLocation}) IN ('at_customer', 'on_site')`,
          sql`lower(${servicesBookingsTable.status}) NOT IN ('cancelled', 'completed', 'rejected')`,
        ))
        .limit(1);
      if (homeBooking) homeContext = true;

      if (!homeContext) {
        const [homeOffering] = await db.select({ id: servicesOfferingsTable.id })
          .from(servicesOfferingsTable)
          .where(and(
            eq(servicesOfferingsTable.businessId, conv.servicesBusinessId),
            eq(servicesOfferingsTable.status, "active"),
            sql`lower(${servicesOfferingsTable.serviceLocation}) = 'at_customer'`,
          ))
          .limit(1);
        // Only force-gate when the business exclusively offers home (not both/shop).
        const [biz] = await db.select({
          mode: servicesBusinessesTable.serviceLocationMode,
        }).from(servicesBusinessesTable)
          .where(eq(servicesBusinessesTable.id, conv.servicesBusinessId))
          .limit(1);
        if (
          homeOffering
          && String(biz?.mode || "").toLowerCase() === "at_customer"
        ) {
          homeContext = true;
        }
      }
    }

    if (!homeContext && isBeautyConv && conv.beautyBusinessId) {
      const [homeAppt] = await db.select({ id: beautyAppointmentsTable.id })
        .from(beautyAppointmentsTable)
        .where(and(
          eq(beautyAppointmentsTable.businessId, conv.beautyBusinessId),
          eq(beautyAppointmentsTable.customerId, req.userId!),
          sql`lower(${beautyAppointmentsTable.serviceLocation}) = 'at_customer'`,
          sql`lower(${beautyAppointmentsTable.status}) NOT IN ('cancelled', 'completed', 'rejected', 'no_show')`,
        ))
        .limit(1);
      if (homeAppt) homeContext = true;

      if (!homeContext) {
        const [biz] = await db.select({
          mode: beautyBusinessesTable.serviceLocationMode,
        }).from(beautyBusinessesTable)
          .where(eq(beautyBusinessesTable.id, conv.beautyBusinessId))
          .limit(1);
        if (String(biz?.mode || "").toLowerCase() === "at_customer") {
          homeContext = true;
        }
      }
    }

    if (homeContext) {
      const access = await evaluateCustomerHomeServiceAccess({
        userId: req.userId!,
        storedLocation: "at_customer",
        selectedLocation: selectedLocation || "at_customer",
      });
      if (!access.allowed) {
        res.status(403).json(customerIdentityRequiredPayload(access));
        return;
      }
    }
  }

  const parsed = SendMessageBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const { content, messageType, mediaUrl, imageUrl, clientMessageId, replyToMessageId } = parsed.data;

  const formatExisting = async (existing: typeof messagesTable.$inferSelect) => {
    const [sender] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));
    return {
      id: existing.id, conversationId: existing.conversationId, senderId: existing.senderId,
      senderName: publicDisplayName(sender?.name), senderAvatar: sender?.avatar ?? null,
      content: existing.content, messageType: existing.messageType, mediaUrl: existing.mediaUrl ?? null,
      imageUrl: existing.imageUrl ?? null, isRead: existing.isRead, isListened: existing.isListened,
      isDeleted: !!(existing as any).isDeleted,
      clientMessageId: (existing as any).clientMessageId ?? null,
      replyToMessageId: (existing as any).replyToMessageId ?? null,
      createdAt: existing.createdAt.toISOString(),
      duplicate: true as const,
    };
  };

  // Idempotent retry via clientMessageId
  if (clientMessageId) {
    const [existing] = await db.select().from(messagesTable).where(and(
      eq(messagesTable.conversationId, id),
      eq(messagesTable.senderId, req.userId!),
      eq(messagesTable.clientMessageId, clientMessageId),
    )).limit(1);
    if (existing) {
      res.json(await formatExisting(existing));
      return;
    }
  }

  // The uploaded media URL is stable across retries, so it acts as an idempotency key.
  if (messageType === "audio" && mediaUrl) {
    const [existing] = await db.select().from(messagesTable).where(and(
      eq(messagesTable.conversationId, id),
      eq(messagesTable.senderId, req.userId!),
      eq(messagesTable.messageType, "audio"),
      eq(messagesTable.mediaUrl, mediaUrl),
    )).limit(1);
    if (existing) {
      res.json(await formatExisting(existing));
      return;
    }
  }

  let replyParent: number | null = null;
  if (replyToMessageId) {
    const [parent] = await db.select({ id: messagesTable.id, conversationId: messagesTable.conversationId })
      .from(messagesTable)
      .where(eq(messagesTable.id, replyToMessageId))
      .limit(1);
    if (parent && parent.conversationId === id) replyParent = parent.id;
  }

  const lastMessagePreview = messageType === "image" ? "📷 Photo"
    : messageType === "video" ? "🎥 Video"
    : messageType === "audio" ? "🎤 Mesaj vwa"
    : content;

  const [msg] = await db.insert(messagesTable).values({
    conversationId: id, senderId: req.userId!,
    content: content || "",
    messageType,
    mediaUrl: mediaUrl ?? null,
    imageUrl: imageUrl ?? null,
    clientMessageId: clientMessageId ?? null,
    replyToMessageId: replyParent,
  } as any).returning();

  // Fraud: scan message for scam patterns + mass-messaging check (fire-and-forget)
  if (content && messageType === "text") {
    void import("../lib/fraudEngine").then(({ assessMessage, assessMassMessaging }) => {
      void assessMessage(req.userId!, content, id);
      void assessMassMessaging(req.userId!);
    });
  }

  await db.update(conversationsTable)
    .set({ lastMessage: lastMessagePreview, lastMessageAt: new Date() })
    .where(eq(conversationsTable.id, id));

  const recipientId = Number(conv.buyerId) === Number(req.userId) ? Number(conv.sellerId) : Number(conv.buyerId);
  const canNotifyRecipient =
    Number.isFinite(recipientId) && recipientId > 0 && recipientId !== Number(req.userId);
  if (canNotifyRecipient) {
    await db.insert(notificationsTable).values({
      userId: recipientId,
      actorId: req.userId!,
      type: "message",
      listingId: conv.listingId ?? null,
      // Conversation id so inbox / WebView can open the thread directly.
      referenceId: id,
    }).catch(() => {});
  }

  const [sender] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));
  const senderIsAdmin = !!(sender?.isAdmin || sender?.isSuperAdmin);

  const msgPayload = {
    id: msg.id, conversationId: msg.conversationId, senderId: msg.senderId,
    senderName: publicDisplayName(sender?.name),
    senderAvatar: sender?.avatar ?? null,
    senderIsAdmin,
    content: msg.content, messageType: msg.messageType, mediaUrl: msg.mediaUrl ?? null,
    imageUrl: msg.imageUrl ?? null,
    isRead: msg.isRead, isListened: msg.isListened,
    isDeleted: false,
    clientMessageId: (msg as any).clientMessageId ?? clientMessageId ?? null,
    replyToMessageId: (msg as any).replyToMessageId ?? replyParent,
    createdAt: msg.createdAt.toISOString(),
  };

  emitNewMessage(id, msgPayload);
  emitConvUpdate(id, { lastMessage: lastMessagePreview, lastMessageAt: msg.createdAt.toISOString() });

  if (canNotifyRecipient) try {
    // Localize the push notification to the recipient's preferred language
    // (en / fr / ht / es). Default: English.
    const [recipient] = await db
      .select({ preferredLanguage: usersTable.preferredLanguage })
      .from(usersTable)
      .where(eq(usersTable.id, recipientId));
    const preferred = String(recipient?.preferredLanguage || "en").toLowerCase();
    const lang = (preferred === "fr" || preferred === "ht" || preferred === "es" ? preferred : "en") as
      "en" | "fr" | "ht" | "es";
    const L = {
      ht: { from: (n: string) => `Mesaj nan men ${n}`, newMsg: "Nouvo mesaj", voice: "🎤 Mesaj vwa" },
      fr: { from: (n: string) => `Message de ${n}`,    newMsg: "Nouveau message", voice: "🎤 Message vocal" },
      en: { from: (n: string) => `Message from ${n}`,  newMsg: "New message",     voice: "🎤 Voice message" },
      es: { from: (n: string) => `Mensaje de ${n}`,    newMsg: "Nuevo mensaje",   voice: "🎤 Mensaje de voz" },
    }[lang];
    const pushBody = messageType === "image" ? "📷 Photo" : messageType === "video" ? "🎥 Video" : messageType === "audio" ? L.voice : content.slice(0, 120);
    const pushSenderName = publicDisplayName(sender?.name, "");
    const isBeautyConv = conv.conversationType === "beauty" || conv.beautyBusinessId != null;
    const autopartsLabel =
      conv.conversationType === "autoparts" || (conv as any).autopartsListingId != null
        ? autopartsSourceLabel(lang)
        : null;
    const baseTitle = pushSenderName ? L.from(pushSenderName) : L.newMsg;
    const pushTitle = isBeautyConv
      ? (pushSenderName ? `${pushSenderName} · ${BEAUTY_SOURCE_LABEL}` : BEAUTY_SOURCE_LABEL)
      : autopartsLabel
        ? `${autopartsLabel} · ${baseTitle}`
        : baseTitle;

    // Count all unread messages for the recipient across ALL conversations
    // (including the one we just inserted) so the badge reflects total unread.
    const recipientConvs = db
      .select({ id: conversationsTable.id })
      .from(conversationsTable)
      .where(or(eq(conversationsTable.buyerId, recipientId), eq(conversationsTable.sellerId, recipientId)));

    const [unreadRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(messagesTable)
      .where(and(
        inArray(messagesTable.conversationId, recipientConvs),
        eq(messagesTable.isRead, false),
        eq(messagesTable.isDeleted, false),
        ne(messagesTable.senderId, recipientId),
      ));
    const badgeCount = unreadRow?.count ?? 1;

    // Fire-and-forget: translate the body into the recipient's language (only
      // when sender/recipient languages differ), then send the pushes. Runs off
      // the request path so message sending is never delayed by translation.
      void (async () => {
        let finalBody = pushBody;
        const rawSenderPref = String(sender?.preferredLanguage || "ht").toLowerCase();
        const senderLang =
          rawSenderPref === "en" || rawSenderPref === "fr" || rawSenderPref === "es" || rawSenderPref === "ht"
            ? rawSenderPref
            : "ht";
        if (messageType === "text" && content?.trim() && senderLang !== lang) {
          try {
            const { translateForPush } = await import("../lib/pushTranslate");
            const translated = await translateForPush(content.slice(0, 300), lang);
            if (translated) finalBody = translated.slice(0, 120);
          } catch { /* keep original */ }
        }
        void sendPushToUser(recipientId, {
          title: pushTitle,
          body: finalBody,
          url: `${SITE_BASE_URL}/messages/${id}`,
          tag: `conv-${id}`,
        });
        void sendExpoPushToUser(recipientId, {
          title: pushTitle,
          body: finalBody,
          data: {
            url: `${SITE_BASE_URL}/messages/${id}`,
            screen: "messages",
            params: { conversationId: String(id) },
            intendedUserId: recipientId,
          },
          sound: "default",
          badge: badgeCount,
          channelId: "flexa-messages",
        });
      })();
  } catch {}

  res.status(201).json(msgPayload);
});

// Mark audio message as listened — called by the recipient when they play a voice note.
// Fires a real-time socket event so the sender's mic icon turns blue instantly.
router.patch("/conversations/:id/messages/:msgId/listened", requireAuth, async (req, res): Promise<void> => {
  const rawId    = Array.isArray(req.params.id)    ? req.params.id[0]    : req.params.id;
  const rawMsgId = Array.isArray(req.params.msgId) ? req.params.msgId[0] : req.params.msgId;
  const convId  = parseInt(rawId,    10);
  const msgId   = parseInt(rawMsgId, 10);
  if (isNaN(convId) || isNaN(msgId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId));
  if (!conv) { res.status(404).json({ error: "Not found" }); return; }
  if (conv.buyerId !== req.userId && conv.sellerId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }

  // Only the recipient (not the sender) should mark a message as listened
  const [msg] = await db.select().from(messagesTable)
    .where(and(eq(messagesTable.id, msgId), eq(messagesTable.conversationId, convId)));
  if (!msg) { res.status(404).json({ error: "Message not found" }); return; }
  if (msg.senderId === req.userId) { res.status(403).json({ error: "Cannot mark own message" }); return; }
  if (msg.isListened) { res.json({ ok: true }); return; }

  await db.update(messagesTable).set({ isListened: true }).where(eq(messagesTable.id, msgId));
  emitAudioListened(convId, msgId);
  res.json({ ok: true });
});

// ─── Delete message (soft-delete) ────────────────────────────────────────────

router.delete("/conversations/:id/messages/:msgId", requireAuth, async (req, res): Promise<void> => {
  const rawId    = String(req.params.id);
  const rawMsgId = String(req.params.msgId);
  const convId   = parseInt(rawId, 10);
  const msgId    = parseInt(rawMsgId, 10);
  if (isNaN(convId) || isNaN(msgId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId));
  if (!conv) { res.status(404).json({ error: "Not found" }); return; }
  if (conv.buyerId !== req.userId && conv.sellerId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }

  const [msg] = await db.select().from(messagesTable)
    .where(and(eq(messagesTable.id, msgId), eq(messagesTable.conversationId, convId)));
  if (!msg) { res.status(404).json({ error: "Message not found" }); return; }
  if (msg.senderId !== req.userId) { res.status(403).json({ error: "You can only delete your own messages" }); return; }
  if (msg.isDeleted) { res.json({ ok: true }); return; }

  await db.transaction(async tx => {
    await tx.update(messagesTable)
      .set({ isDeleted: true, deletedAt: new Date(), content: "", mediaUrl: null, imageUrl: null, mediaDuration: null })
      .where(eq(messagesTable.id, msgId));
    await tx.execute(sql`DELETE FROM message_translations WHERE message_id = ${msgId}`);
    await tx.execute(sql`UPDATE conversations SET last_message = NULL WHERE id = ${convId}
      AND (SELECT id FROM messages WHERE conversation_id = ${convId}
           ORDER BY created_at DESC, id DESC LIMIT 1) = ${msgId}`);
  });
  emitMsgDeleted(convId, msgId);
  res.json({ ok: true });
});

export default router;
