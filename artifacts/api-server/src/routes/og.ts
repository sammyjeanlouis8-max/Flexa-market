import { Router } from "express";
import { db, listingsTable, usersTable, wholesaleProductsTable } from "@workspace/db";
import { eq, sql as dsql } from "drizzle-orm";
import { logger } from "../lib/logger";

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

export default router;
