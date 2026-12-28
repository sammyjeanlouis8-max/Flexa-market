import { Router } from "express";
import {
  db,
  listingsTable,
  usersTable,
  wholesaleProductsTable,
  restaurantsTable,
  beautyBusinessesTable,
  servicesBusinessesTable,
  autopartsListingsTable,
} from "@workspace/db";
import { eq, sql as dsql } from "drizzle-orm";
import { logger } from "../lib/logger";
import {
  absoluteImageUrl,
  renderOgCardHtml,
  requestBaseUrl,
} from "../lib/ogCardHtml";

async function rawQ<T = Record<string, unknown>>(text: string): Promise<T[]> {
  const result = await db.execute(dsql.raw(text));
  return ((result as any).rows ?? result) as T[];
}

const router = Router();

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * GET /api/og/:id
 *
 * Open Graph preview endpoint for WhatsApp, Facebook, Telegram, etc.
 * Social media crawlers hit this URL and get OG meta tags (title, image,
 * description, price).  Real users are instantly redirected to the SPA
 * listing page at /listings/:id via meta-refresh + JS.
 *
 * The WhatsApp share message embeds this URL so the chat shows a rich
 * product card instead of a bare link.
 */
router.get("/og/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).send("Invalid listing ID");
    return;
  }

  try {
    const rows = await db
      .select({
        id: listingsTable.id,
        title: listingsTable.title,
        description: listingsTable.description,
        price: listingsTable.price,
        currency: listingsTable.currency,
        images: listingsTable.images,
        location: listingsTable.location,
        city: listingsTable.city,
        country: listingsTable.country,
        sellerName: usersTable.name,
      })
      .from(listingsTable)
      .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
      .where(eq(listingsTable.id, id))
      .limit(1);

    if (!rows.length) {
      res.status(404).send("Listing not found");
      return;
    }

    const listing = rows[0]!;

    const host = req.get("host") ?? "localhost";
    const protocol = host.startsWith("localhost") ? "http" : "https";
    const baseUrl = `${protocol}://${host}`;
    const listingUrl = `${baseUrl}/listings/${id}`;

    const currency = listing.currency ?? "USD";
    const priceNum = typeof listing.price === "number" ? listing.price : parseFloat(String(listing.price));
    const priceStr = currency === "HTG"
      ? `${priceNum.toLocaleString("fr-HT")} HTG`
      : `$${priceNum.toLocaleString("en-US")} USD`;

    const images = (listing.images as string[] | null) ?? [];
    let ogImage = images[0] ?? null;
    if (ogImage && ogImage.startsWith("/")) {
      ogImage = `${baseUrl}${ogImage}`;
    }
    if (!ogImage) {
      ogImage = `${baseUrl}/favicon.svg`;
    }

    const locationStr = listing.city ?? listing.location ?? listing.country ?? "";
    const sellerName = listing.sellerName ?? "FLEXA MARKET";

    const ogTitle = escapeHtml(listing.title);
    const ogDesc = escapeHtml(
      [
        priceStr,
        locationStr || null,
        listing.description ? listing.description.slice(0, 100) : null,
      ]
        .filter(Boolean)
        .join(" • ")
    );
    const ogImageSafe = escapeHtml(ogImage);
    const listingUrlSafe = escapeHtml(listingUrl);

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=600");

    res.send(`<!DOCTYPE html>
<html lang="ht">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${ogTitle} — FLEXA MARKET</title>

  <!-- Open Graph — WhatsApp, Facebook, Telegram, iMessage -->
  <meta property="og:type" content="product" />
  <meta property="og:site_name" content="FLEXA MARKET" />
  <meta property="og:url" content="${listingUrlSafe}" />
  <meta property="og:title" content="${ogTitle}" />
  <meta property="og:description" content="${ogDesc}" />
  <meta property="og:image" content="${ogImageSafe}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${ogTitle}" />
  <meta property="og:locale" content="ht_HT" />

  <!-- Twitter / X Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${ogTitle}" />
  <meta name="twitter:description" content="${ogDesc}" />
  <meta name="twitter:image" content="${ogImageSafe}" />

  <!-- Product schema -->
  <meta name="description" content="${ogDesc}" />
  <meta property="product:price:amount" content="${priceNum}" />
  <meta property="product:price:currency" content="${currency}" />

  <!-- Instant redirect for real users (crawlers ignore these) -->
  <meta http-equiv="refresh" content="0;url=${listingUrlSafe}" />
  <script>window.location.replace("${listingUrlSafe}");</script>
</head>
<body style="margin:0;padding:2rem;font-family:system-ui,sans-serif;background:#fff;color:#111;text-align:center">
  <p style="color:#aaa;font-size:13px;margin-bottom:12px">Ap redirijé ou sou FLEXA MARKET…</p>
  <a href="${listingUrlSafe}" style="color:#f97316;font-size:20px;font-weight:700;text-decoration:none;display:block">
    ${ogTitle}
  </a>
  <p style="color:#555;font-size:15px;margin-top:8px">${escapeHtml(priceStr)}</p>
  ${locationStr ? `<p style="color:#888;font-size:13px">${escapeHtml(locationStr)}</p>` : ""}
  <p style="color:#bbb;font-size:12px;margin-top:16px">Vendu pa ${escapeHtml(sellerName)} sou FLEXA MARKET</p>
</body>
</html>`);
  } catch (err) {
    logger.error({ err }, "OG preview endpoint error");
    res.status(500).send("Server error");
  }
});

/**
 * GET /api/og/music/:id
 *
 * Open Graph preview for music share links.
 * WhatsApp/Telegram/iMessage bots read the OG tags and show the song cover.
 * Real users are immediately redirected to /music/play/:id in the SPA.
 */
router.get("/og/music/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).send("Invalid track ID"); return; }

  try {
    // Mirror GET /api/music/:id — uploader display name + Wasabi cover_storage_key.
    // Raw artist/cover_url alone yield wrong WhatsApp cards (genre text + generic OG image).
    const [row] = await rawQ<{
      id: number;
      title: string;
      artist: string;
      cover_url: string | null;
      cover_storage_key: string | null;
      play_count: number;
      uploader_name: string | null;
    }>(`SELECT mt.id, mt.title, mt.artist, mt.cover_url, mt.cover_storage_key, mt.play_count,
               u.name AS uploader_name
        FROM music_tracks mt
        LEFT JOIN users u ON u.id = mt.artist_user_id
        WHERE mt.id = ${id} AND mt.is_active = TRUE
        LIMIT 1`);

    if (!row) { res.status(404).send("Track not found"); return; }

    const host     = req.get("host") ?? "flexamarket.com";
    const protocol = host.startsWith("localhost") ? "http" : "https";
    const baseUrl  = `${protocol}://${host}`;
    const trackUrl = `${baseUrl}/music/play/${id}`;
    const displayArtist =
      (row.uploader_name && String(row.uploader_name).trim()) ||
      (row.artist && String(row.artist).trim()) ||
      "Flexa Music";

    // Prefer private Wasabi cover proxy (same as toClientTrack); then public cover_url.
    let coverUrl: string;
    const coverKey = row.cover_storage_key ? String(row.cover_storage_key) : "";
    if (coverKey && !coverKey.startsWith("cld:")) {
      coverUrl = `${baseUrl}/api/storage/wasabi-image?key=${encodeURIComponent(coverKey)}`;
    } else if (row.cover_url) {
      coverUrl = row.cover_url.startsWith("http")
        ? row.cover_url
        : `${baseUrl}${row.cover_url}`;
    } else {
      coverUrl = `${baseUrl}/opengraph.jpg`;
    }
    // WhatsApp rejects SVG og:image — fall back to marketplace JPEG.
    if (/\.svg(\?|$)/i.test(coverUrl)) {
      coverUrl = `${baseUrl}/opengraph.jpg`;
    }
    // Cloudinary AVIF/WebP often fail in WhatsApp crawlers — force JPEG when possible.
    if (coverUrl.includes("res.cloudinary.com") && coverUrl.includes("/upload/")) {
      coverUrl = coverUrl.replace("/upload/", "/upload/f_jpg,q_auto:good/");
    }

    const ogTitle = escapeHtml(`${row.title} — ${displayArtist}`);
    const ogDesc  = escapeHtml(
      `${row.play_count > 0 ? `${row.play_count.toLocaleString()} jwe • ` : ""}Koute « ${row.title} » pa ${displayArtist} sou Flexa Music`
    );
    const ogImg   = escapeHtml(coverUrl);
    const urlSafe = escapeHtml(trackUrl);
    const ogImgType = coverUrl.toLowerCase().includes(".png")
      ? "image/png"
      : "image/jpeg";

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    // Short cache so cover/artist fixes propagate; Vary avoids CDN mixing bot vs SPA HTML.
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res.setHeader("Vary", "User-Agent");

    res.send(`<!DOCTYPE html>
<html lang="ht">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${ogTitle} · Flexa Music</title>

  <!-- Open Graph — WhatsApp, Facebook, Telegram, iMessage -->
  <meta property="og:type"              content="music.song" />
  <meta property="og:site_name"         content="Flexa Music" />
  <meta property="og:url"               content="${urlSafe}" />
  <meta property="og:title"             content="${ogTitle}" />
  <meta property="og:description"       content="${ogDesc}" />
  <meta property="og:image"             content="${ogImg}" />
  <meta property="og:image:secure_url"  content="${ogImg}" />
  <meta property="og:image:type"        content="${ogImgType}" />
  <meta property="og:image:width"       content="1200" />
  <meta property="og:image:height"      content="1200" />
  <meta property="og:image:alt"         content="${ogTitle}" />
  <meta property="og:audio"             content="${urlSafe}" />
  <meta property="og:locale"            content="ht_HT" />
  <meta property="music:musician"       content="${escapeHtml(displayArtist)}" />

  <!-- Twitter / X Card -->
  <meta name="twitter:card"             content="summary_large_image" />
  <meta name="twitter:title"            content="${ogTitle}" />
  <meta name="twitter:description"      content="${ogDesc}" />
  <meta name="twitter:image"            content="${ogImg}" />

  <meta name="description" content="${ogDesc}" />

  <!-- Instant redirect for real users -->
  <meta http-equiv="refresh" content="0;url=${urlSafe}" />
  <script>window.location.replace("${urlSafe}");</script>
</head>
<body style="margin:0;padding:2rem;font-family:system-ui,sans-serif;background:#0a0a0a;color:#fff;text-align:center">
  <p style="color:#aaa;font-size:13px;margin-bottom:12px">Ap redirijé ou sou Flexa Music…</p>
  <a href="${urlSafe}" style="color:#c026d3;font-size:20px;font-weight:700;text-decoration:none;display:block">
    ${ogTitle}
  </a>
  <p style="color:#888;font-size:13px;margin-top:8px">${ogDesc}</p>
</body>
</html>`);
  } catch (err) {
    logger.error({ err }, "OG music preview error");
    res.status(500).send("Server error");
  }
});

/**
 * GET /api/og/wholesale/:id
 *
 * Open Graph preview for wholesale product shares (WhatsApp / FB / iMessage).
 * Humans redirect to /wholesale/products/:id; bots get product title + image.
 */
router.get("/og/wholesale/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).send("Invalid product ID");
    return;
  }

  try {
    const rows = await db
      .select({
        id: wholesaleProductsTable.id,
        title: wholesaleProductsTable.title,
        description: wholesaleProductsTable.description,
        unitPrice: wholesaleProductsTable.unitPrice,
        currency: wholesaleProductsTable.currency,
        images: wholesaleProductsTable.images,
        city: wholesaleProductsTable.city,
        country: wholesaleProductsTable.country,
        warehouseCity: wholesaleProductsTable.warehouseCity,
        warehouseName: wholesaleProductsTable.warehouseName,
        minOrderQty: wholesaleProductsTable.minOrderQty,
        status: wholesaleProductsTable.status,
        reviewStatus: wholesaleProductsTable.reviewStatus,
        sellerName: usersTable.name,
      })
      .from(wholesaleProductsTable)
      .leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id))
      .where(eq(wholesaleProductsTable.id, id))
      .limit(1);

    if (!rows.length) {
      res.status(404).send("Product not found");
      return;
    }

    const product = rows[0]!;
    const host = req.get("host") ?? "flexamarket.com";
    const protocol = host.startsWith("localhost") ? "http" : "https";
    const baseUrl = `${protocol}://${host}`;
    const productUrl = `${baseUrl}/wholesale/products/${id}`;

    const currency = product.currency ?? "USD";
    const priceNum =
      typeof product.unitPrice === "number"
        ? product.unitPrice
        : parseFloat(String(product.unitPrice));
    const priceStr =
      currency === "HTG"
        ? `${priceNum.toLocaleString("fr-HT")} HTG`
        : `$${priceNum.toLocaleString("en-US")} ${currency}`;

    const images = (product.images as string[] | null) ?? [];
    let ogImage = images[0] ?? null;
    if (ogImage && ogImage.startsWith("/")) {
      ogImage = `${baseUrl}${ogImage}`;
    }
    if (!ogImage) {
      ogImage = `${baseUrl}/opengraph.jpg`;
    }
    if (/\.svg(\?|$)/i.test(ogImage)) {
      ogImage = `${baseUrl}/opengraph.jpg`;
    }
    if (ogImage.includes("res.cloudinary.com") && ogImage.includes("/upload/")) {
      ogImage = ogImage.replace("/upload/", "/upload/f_jpg,q_auto:good/");
    }

    const locationStr =
      product.warehouseCity || product.city || product.warehouseName || product.country || "";
    const sellerName = product.sellerName ?? "Flexa Wholesale";
    const moq =
      product.minOrderQty && product.minOrderQty > 1
        ? `MOQ ${product.minOrderQty}`
        : null;

    const ogTitle = escapeHtml(product.title);
    const ogDesc = escapeHtml(
      [priceStr, moq, locationStr || null, product.description ? product.description.slice(0, 100) : null]
        .filter(Boolean)
        .join(" • "),
    );
    const ogImageSafe = escapeHtml(ogImage);
    const productUrlSafe = escapeHtml(productUrl);
    const ogImgType = ogImage.toLowerCase().includes(".png") ? "image/png" : "image/jpeg";

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res.setHeader("Vary", "User-Agent");

    res.send(`<!DOCTYPE html>
<html lang="ht">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${ogTitle} — Flexa Wholesale</title>

  <meta property="og:type" content="product" />
  <meta property="og:site_name" content="Flexa Wholesale" />
  <meta property="og:url" content="${productUrlSafe}" />
  <meta property="og:title" content="${ogTitle}" />
  <meta property="og:description" content="${ogDesc}" />
  <meta property="og:image" content="${ogImageSafe}" />
  <meta property="og:image:secure_url" content="${ogImageSafe}" />
  <meta property="og:image:type" content="${ogImgType}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${ogTitle}" />
  <meta property="og:locale" content="ht_HT" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${ogTitle}" />
  <meta name="twitter:description" content="${ogDesc}" />
  <meta name="twitter:image" content="${ogImageSafe}" />

  <meta name="description" content="${ogDesc}" />
  <meta property="product:price:amount" content="${priceNum}" />
  <meta property="product:price:currency" content="${currency}" />

  <meta http-equiv="refresh" content="0;url=${productUrlSafe}" />
  <script>window.location.replace("${productUrlSafe}");</script>
</head>
<body style="margin:0;padding:2rem;font-family:system-ui,sans-serif;background:#fff;color:#111;text-align:center">
  <p style="color:#aaa;font-size:13px;margin-bottom:12px">Ap redirijé ou sou Flexa Wholesale…</p>
  <a href="${productUrlSafe}" style="color:#005C40;font-size:20px;font-weight:700;text-decoration:none;display:block">
    ${ogTitle}
  </a>
  <p style="color:#555;font-size:15px;margin-top:8px">${escapeHtml(priceStr)}</p>
  ${locationStr ? `<p style="color:#888;font-size:13px">${escapeHtml(locationStr)}</p>` : ""}
  <p style="color:#bbb;font-size:12px;margin-top:16px">Vann pa ${escapeHtml(sellerName)} sou Flexa Wholesale</p>
</body>
</html>`);
  } catch (err) {
    logger.error({ err }, "OG wholesale preview error");
    res.status(500).send("Server error");
  }
});

function sendOg(
  res: Parameters<typeof router.get>[1] extends (...args: infer A) => any
    ? A[1]
    : never,
  opts: Parameters<typeof renderOgCardHtml>[0],
) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
  res.setHeader("Vary", "User-Agent");
  res.send(renderOgCardHtml(opts));
}

/** GET /api/og/restaurant/:id */
router.get("/og/restaurant/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).send("Invalid restaurant ID"); return; }
  try {
    const [row] = await db
      .select({
        id: restaurantsTable.id,
        name: restaurantsTable.name,
        description: restaurantsTable.description,
        coverUrl: restaurantsTable.coverUrl,
        logoUrl: restaurantsTable.logoUrl,
        galleryPhotos: restaurantsTable.galleryPhotos,
        city: restaurantsTable.city,
        country: restaurantsTable.country,
        cuisineTags: restaurantsTable.cuisineTags,
      })
      .from(restaurantsTable)
      .where(eq(restaurantsTable.id, id))
      .limit(1);
    if (!row) { res.status(404).send("Restaurant not found"); return; }
    const baseUrl = requestBaseUrl(req);
    const gallery = (row.galleryPhotos as string[] | null) ?? [];
    const image = absoluteImageUrl(row.coverUrl || gallery[0] || row.logoUrl, baseUrl);
    const place = [row.city, row.country].filter(Boolean).join(", ");
    const tags = Array.isArray(row.cuisineTags) ? row.cuisineTags.slice(0, 3).join(" · ") : "";
    sendOg(res as any, {
      title: row.name,
      description: [tags || null, place || null, row.description?.slice(0, 120) || null]
        .filter(Boolean)
        .join(" • ") || "Flexa Restaurant",
      image,
      canonicalUrl: `${baseUrl}/restaurant/${id}`,
      siteName: "Flexa Restaurant",
      accentColor: "#105D33",
      type: "restaurant.restaurant",
    });
  } catch (err) {
    logger.error({ err }, "OG restaurant preview error");
    res.status(500).send("Server error");
  }
});

/** GET /api/og/beauty/:id */
router.get("/og/beauty/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).send("Invalid beauty business ID"); return; }
  try {
    const [row] = await db
      .select({
        id: beautyBusinessesTable.id,
        name: beautyBusinessesTable.name,
        description: beautyBusinessesTable.description,
        coverUrl: beautyBusinessesTable.coverUrl,
        logoUrl: beautyBusinessesTable.logoUrl,
        city: beautyBusinessesTable.city,
        country: beautyBusinessesTable.country,
        businessType: beautyBusinessesTable.businessType,
      })
      .from(beautyBusinessesTable)
      .where(eq(beautyBusinessesTable.id, id))
      .limit(1);
    if (!row) { res.status(404).send("Beauty business not found"); return; }
    const baseUrl = requestBaseUrl(req);
    const image = absoluteImageUrl(row.coverUrl || row.logoUrl, baseUrl);
    const place = [row.city, row.country].filter(Boolean).join(", ");
    sendOg(res as any, {
      title: row.name,
      description: [row.businessType?.replace(/_/g, " ") || null, place || null, row.description?.slice(0, 120) || null]
        .filter(Boolean)
        .join(" • ") || "Séduire Beauty",
      image,
      canonicalUrl: `${baseUrl}/beauty/${id}`,
      siteName: "Séduire Beauty",
      accentColor: "#C026D3",
      type: "business.business",
    });
  } catch (err) {
    logger.error({ err }, "OG beauty preview error");
    res.status(500).send("Server error");
  }
});

/** GET /api/og/services/digital/:id — digital gig listing */
router.get("/og/services/digital/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).send("Invalid digital listing ID"); return; }
  try {
    const [row] = await rawQ<{
      id: number;
      title: string;
      description: string;
      cover_image: string | null;
      gallery: string[] | null;
      category: string | null;
      seller_name: string | null;
      starting_price_cents: number | null;
      starting_currency: string | null;
    }>(`SELECT l.id, l.title, l.description, l.cover_image, l.gallery, l.category,
              u.name AS seller_name,
              (SELECT MIN(p.price_cents) FROM digital_service_packages p WHERE p.listing_id = l.id) AS starting_price_cents,
              (SELECT p.currency FROM digital_service_packages p WHERE p.listing_id = l.id ORDER BY p.price_cents ASC LIMIT 1) AS starting_currency
       FROM digital_service_listings l
       LEFT JOIN users u ON u.id = l.seller_id
       WHERE l.id = ${id} AND COALESCE(l.status, '') <> 'deleted'
       LIMIT 1`);
    if (!row) { res.status(404).send("Digital listing not found"); return; }
    const baseUrl = requestBaseUrl(req);
    const gallery = Array.isArray(row.gallery) ? row.gallery : [];
    const image = absoluteImageUrl(row.cover_image || gallery[0], baseUrl);
    const price =
      row.starting_price_cents != null
        ? `${((row.starting_price_cents || 0) / 100).toLocaleString("en-US")} ${row.starting_currency || "USD"}`
        : null;
    sendOg(res as any, {
      title: row.title,
      description: [price ? `From ${price}` : null, row.category || null, row.seller_name || null, row.description?.slice(0, 100) || null]
        .filter(Boolean)
        .join(" • ") || "Flexa Digital Services",
      image,
      canonicalUrl: `${baseUrl}/services/digital/${id}`,
      siteName: "Flexa Services",
      accentColor: "#00583B",
      type: "product",
      priceAmount: row.starting_price_cents != null ? (row.starting_price_cents / 100) : null,
      priceCurrency: row.starting_currency || "USD",
    });
  } catch (err) {
    logger.error({ err }, "OG digital services preview error");
    res.status(500).send("Server error");
  }
});

/** GET /api/og/services/:id — local services business */
router.get("/og/services/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).send("Invalid services business ID"); return; }
  try {
    const [row] = await db
      .select({
        id: servicesBusinessesTable.id,
        name: servicesBusinessesTable.name,
        description: servicesBusinessesTable.description,
        coverUrl: servicesBusinessesTable.coverUrl,
        logoUrl: servicesBusinessesTable.logoUrl,
        city: servicesBusinessesTable.city,
        country: servicesBusinessesTable.country,
        businessType: servicesBusinessesTable.businessType,
        serviceDomain: servicesBusinessesTable.serviceDomain,
      })
      .from(servicesBusinessesTable)
      .where(eq(servicesBusinessesTable.id, id))
      .limit(1);
    if (!row) { res.status(404).send("Services business not found"); return; }
    const baseUrl = requestBaseUrl(req);
    const image = absoluteImageUrl(row.coverUrl || row.logoUrl, baseUrl);
    const place = [row.city, row.country].filter(Boolean).join(", ");
    sendOg(res as any, {
      title: row.name,
      description: [row.businessType?.replace(/_/g, " ") || null, place || null, row.description?.slice(0, 120) || null]
        .filter(Boolean)
        .join(" • ") || "Flexa Services",
      image,
      canonicalUrl: `${baseUrl}/services/${id}`,
      siteName: "Flexa Services",
      accentColor: "#00583B",
      type: "business.business",
    });
  } catch (err) {
    logger.error({ err }, "OG services preview error");
    res.status(500).send("Server error");
  }
});

/** GET /api/og/autoparts/:id */
router.get("/og/autoparts/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).send("Invalid autoparts listing ID"); return; }
  try {
    const [row] = await db
      .select({
        id: autopartsListingsTable.id,
        title: autopartsListingsTable.title,
        description: autopartsListingsTable.description,
        photos: autopartsListingsTable.photos,
        priceMinor: autopartsListingsTable.priceMinor,
        currency: autopartsListingsTable.currency,
        brand: autopartsListingsTable.brand,
        city: autopartsListingsTable.city,
        country: autopartsListingsTable.country,
        condition: autopartsListingsTable.condition,
      })
      .from(autopartsListingsTable)
      .where(eq(autopartsListingsTable.id, id))
      .limit(1);
    if (!row) { res.status(404).send("Autoparts listing not found"); return; }
    const baseUrl = requestBaseUrl(req);
    const photos = Array.isArray(row.photos) ? row.photos : [];
    const image = absoluteImageUrl(photos[0], baseUrl);
    const priceNum = (row.priceMinor || 0) / 100;
    const priceStr = `${priceNum.toLocaleString("en-US")} ${row.currency || "USD"}`;
    const place = [row.city, row.country].filter(Boolean).join(", ");
    sendOg(res as any, {
      title: row.title,
      description: [priceStr, row.brand || null, row.condition || null, place || null, row.description?.slice(0, 100) || null]
        .filter(Boolean)
        .join(" • "),
      image,
      canonicalUrl: `${baseUrl}/autoparts/product/${id}`,
      siteName: "Flexa Autoparts",
      accentColor: "#0F172A",
      type: "product",
      priceAmount: priceNum,
      priceCurrency: row.currency || "USD",
    });
  } catch (err) {
    logger.error({ err }, "OG autoparts preview error");
    res.status(500).send("Server error");
  }
});

/** GET /api/og/video/:id — promo/video shares reuse market listing OG data */
router.get("/og/video/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).send("Invalid video listing ID"); return; }
  try {
    const [listing] = await db
      .select({
        id: listingsTable.id,
        title: listingsTable.title,
        description: listingsTable.description,
        price: listingsTable.price,
        currency: listingsTable.currency,
        images: listingsTable.images,
        city: listingsTable.city,
        country: listingsTable.country,
      })
      .from(listingsTable)
      .where(eq(listingsTable.id, id))
      .limit(1);
    if (!listing) { res.status(404).send("Video listing not found"); return; }
    const baseUrl = requestBaseUrl(req);
    const images = (listing.images as string[] | null) ?? [];
    const image = absoluteImageUrl(images[0], baseUrl);
    const priceNum = typeof listing.price === "number" ? listing.price : parseFloat(String(listing.price));
    const priceStr = `${priceNum.toLocaleString("en-US")} ${listing.currency || "USD"}`;
    sendOg(res as any, {
      title: listing.title,
      description: [priceStr, listing.city || listing.country || null, listing.description?.slice(0, 100) || null]
        .filter(Boolean)
        .join(" • "),
      image,
      canonicalUrl: `${baseUrl}/videos/watch?selected=${id}`,
      siteName: "Flexa Market",
      accentColor: "#f97316",
      type: "video.other",
      priceAmount: priceNum,
      priceCurrency: listing.currency || "USD",
    });
  } catch (err) {
    logger.error({ err }, "OG video preview error");
    res.status(500).send("Server error");
  }
});

export default router;
