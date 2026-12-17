import { musicEnabled } from "../lib/musicFeature";
/**
 * Flexa Market homepage intelligent hero banners.
 * Public GET is country-scoped + cached. Admin CRUD is Super Admin only.
 * Does not modify paid Boost entitlements.
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireSuperAdmin } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { enqueueListingHeroImageEval } from "../lib/marketHeroImageEval";

const router: IRouter = Router();

type BannerRow = {
  id: string;
  source: "official" | "seller";
  imageUrl: string;
  title: string;
  subtitle: string;
  description: string;
  buttonLabel: string;
  targetUrl: string;
  countryCode: string;
  enabled: boolean;
  startsAt?: string | null;
  expiresAt?: string | null;
  priceLabel?: string | null;
  listingId?: number | null;
  sortOrder?: number;
};

const cache = new Map<string, { expires: number; banners: BannerRow[] }>();
const CACHE_TTL_MS = 60_000;

function invalidateHomeBannerCache(country?: string) {
  if (!country) {
    cache.clear();
    return;
  }
  const prefix = `${String(country).toLowerCase()}|`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

function dayKey() {
  return new Date().toISOString().slice(0, 10);
}

function dailyRank(id: string): number {
  let hash = 0;
  const raw = `${dayKey()}:${id}`;
  for (let i = 0; i < raw.length; i++) hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  return hash;
}

function officialFallbacks(country: string, lang: string): BannerRow[] {
  const shop =
    lang === "fr"
      ? "Acheter"
      : lang === "ht"
        ? "Achte"
        : lang === "es"
          ? "Comprar"
          : "Shop Now";
  const items: Array<Omit<BannerRow, "countryCode" | "enabled" | "buttonLabel" | "source">> = [
    {
      id: "official-tech",
      imageUrl:
        "https://images.unsplash.com/photo-1498049794561-7780e7231661?auto=format&fit=crop&w=1600&h=900&q=80",
      title: lang === "fr" ? "Tech & plus" : lang === "es" ? "Ofertas Tech" : lang === "ht" ? "Teknoloji" : "Tech Deals",
      subtitle: lang === "fr" ? "Électronique" : lang === "es" ? "y Más" : lang === "ht" ? "ak Plis" : "& More",
      description:
        lang === "fr"
          ? "Téléphones, ordinateurs et accessoires de vendeurs vérifiés."
          : lang === "es"
            ? "Electrónica, teléfonos, laptops y accesorios de vendedores confiables."
            : lang === "ht"
              ? "Telefòn, òdinatè ak akseswa nan men vandè serye."
              : "Electronics, phones, laptops and accessories from trusted sellers.",
      targetUrl: "/search?category=electronics",
      sortOrder: 1,
    },
    {
      id: "official-fashion",
      imageUrl:
        "https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1600&h=900&q=80",
      title: lang === "fr" ? "Mode" : lang === "es" ? "Moda" : "Fashion",
      subtitle: lang === "fr" ? "Nouveautés" : "Fresh Styles",
      description:
        lang === "fr"
          ? "Vêtements, chaussures et accessoires pour tous les jours."
          : "Clothes, shoes and accessories for every day.",
      targetUrl: "/search?category=fashion",
      sortOrder: 2,
    },
    {
      id: "official-home",
      imageUrl:
        "https://images.unsplash.com/photo-1556911220-bff31c812dce?auto=format&fit=crop&w=1600&h=900&q=80",
      title: lang === "fr" ? "Maison" : "Home & Kitchen",
      subtitle: lang === "fr" ? "Essentiels" : "Everyday Essentials",
      description:
        lang === "fr"
          ? "Appareils et articles pour la maison sur Flexa Market."
          : "Appliances and home goods from verified marketplace sellers.",
      targetUrl: "/search?category=home",
      sortOrder: 3,
    },
    {
      id: "official-deals",
      imageUrl:
        "https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?auto=format&fit=crop&w=1600&h=900&q=80",
      title: lang === "fr" ? "Sélection du jour" : "Today's Picks",
      subtitle: lang === "fr" ? "Près de vous" : "Shop Local",
      description:
        lang === "fr"
          ? "Parcourez de vraies annonces près de chez vous."
          : "Browse real listings near you on Flexa Market.",
      targetUrl: "/search",
      sortOrder: 4,
    },
    {
      id: "official-sell",
      imageUrl:
        "https://images.unsplash.com/photo-1556742049-0cfed4f7a7d8?auto=format&fit=crop&w=1600&h=900&q=80",
      title: lang === "fr" ? "Vendez sur Flexa" : "Sell on Flexa",
      subtitle: lang === "fr" ? "Touchez des acheteurs" : "Reach Buyers",
      description:
        lang === "fr"
          ? "Publiez vos produits et développez-vous avec Flexa Market."
          : "List your products and grow with Flexa Market.",
      targetUrl: "/sell",
      sortOrder: 5,
    },
    {
      id: "official-modules",
      imageUrl:
        "https://images.unsplash.com/photo-1556741533-f6acd64748f4?auto=format&fit=crop&w=1600&h=900&q=80",
      title: lang === "fr" ? "Plus sur Flexa" : "More on Flexa",
      subtitle: "Modules",
      description:
        lang === "fr"
          ? "Restaurant, Gros, Beauté, Services, Auto Parts."
          : "Restaurant, Wholesale, Beauty, Services, Auto Parts.",
      targetUrl: "/restaurant",
      sortOrder: 6,
    },
    {
      id: "official-beauty",
      imageUrl:
        "https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=1600&h=900&q=80",
      title: lang === "fr" ? "Séduire Beauty" : lang === "es" ? "Séduire Beauty" : "Séduire Beauty",
      subtitle: lang === "fr" ? "Sublimez-vous" : lang === "es" ? "Luce tu mejor versión" : "Look Your Best",
      description:
        lang === "fr"
          ? "Produits de beauté de vendeurs Flexa vérifiés."
          : "Beauty products and essentials from verified Flexa sellers.",
      targetUrl: "/beauty",
      sortOrder: 7,
    },
    {
      id: "official-services",
      imageUrl:
        "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=1600&h=900&q=80",
      title: lang === "fr" ? "Flexa Services" : "Flexa Services",
      subtitle: lang === "fr" ? "Pros locaux" : lang === "es" ? "Profesionales locales" : "Book Local Pros",
      description:
        lang === "fr"
          ? "Trouvez des services locaux de confiance dans votre pays."
          : "Find trusted local services across your country.",
      targetUrl: "/services",
      sortOrder: 8,
    },
    {
      id: "official-autoparts",
      imageUrl:
        "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=1600&h=900&q=80",
      title: lang === "fr" ? "Pièces auto" : lang === "es" ? "Autopartes" : "Auto Parts",
      subtitle: lang === "fr" ? "Roulez confiant" : "Fit & Drive",
      description:
        lang === "fr"
          ? "Parcourez des pièces auto de vendeurs autorisés."
          : "Browse auto parts from authorized marketplace sellers.",
      targetUrl: "/autoparts",
      sortOrder: 9,
    },
    {
      id: "official-music",
      imageUrl:
        "https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=1600&h=900&q=80",
      title: "Flexa Music",
      subtitle: lang === "fr" ? "Écoutez" : lang === "es" ? "Escucha y descubre" : "Listen & Discover",
      description:
        lang === "fr"
          ? "Découvrez des titres et artistes sur Flexa Music."
          : "Discover tracks and artists on Flexa Music.",
      targetUrl: "/music",
      sortOrder: 10,
    },
  ];
  return items.map((b) => ({
    ...b,
    source: "official" as const,
    countryCode: country,
    enabled: true,
    buttonLabel: shop,
  }));
}

async function loadOfficialFromDb(country: string): Promise<BannerRow[]> {
  try {
    const res = await db.execute(sql`
      SELECT id::text AS id, source, image_url AS "imageUrl", title, subtitle, description,
             button_label AS "buttonLabel", target_url AS "targetUrl", country_code AS "countryCode",
             enabled, starts_at AS "startsAt", expires_at AS "expiresAt", sort_order AS "sortOrder"
      FROM market_hero_banners
      WHERE source = 'official'
        AND enabled = TRUE
        AND LOWER(country_code) = LOWER(${country})
        AND (starts_at IS NULL OR starts_at <= NOW())
        AND (expires_at IS NULL OR expires_at > NOW())
      ORDER BY sort_order ASC, id ASC
      LIMIT 20
    `);
    const rows = ((res as any)?.rows ?? res) as BannerRow[];
    return Array.isArray(rows) ? rows : [];
  } catch (err: any) {
    logger.warn({ err: err?.message }, "market_hero_banners read failed — using fallbacks");
    return [];
  }
}

async function loadSellerCandidates(country: string): Promise<BannerRow[]> {
  try {
    // Include: (1) AI-approved consented heroes, (2) active paid Boost listings with real photos.
    // Boost priority does not change paid Boost entitlements — selection only.
    const res = await db.execute(sql`
      SELECT
        l.id,
        l.user_id AS seller_id,
        l.title,
        l.images,
        l.country,
        l.category_id,
        l.status,
        l.moderation_status,
        l.lifecycle_status,
        COALESCE(l.stock_quantity, 1) AS stock_quantity,
        COALESCE(l.promotional_consent, FALSE) AS promotional_consent,
        COALESCE(l.hero_image_approved, FALSE) AS hero_image_approved,
        COALESCE(l.hero_image_quality_score, 0) AS hero_image_quality_score,
        COALESCE(e.image_width, 0) AS image_width,
        COALESCE(e.image_height, 0) AS image_height,
        l.price,
        l.currency,
        l.updated_at,
        u.is_banned AS seller_banned,
        u.is_admin_suspended AS seller_suspended,
        EXISTS (
          SELECT 1 FROM boosts b
          WHERE b.listing_id = l.id
            AND b.payment_status = 'paid'
            AND b.expires_at > NOW()
            AND COALESCE(b.campaign_status, 'active') IN ('active', 'pending', 'completed')
        ) AS is_boosted
      FROM listings l
      JOIN users u ON u.id = l.user_id
      LEFT JOIN LATERAL (
        SELECT image_width, image_height
        FROM listing_hero_image_evals
        WHERE listing_id = l.id
        ORDER BY evaluated_at DESC
        LIMIT 1
      ) e ON TRUE
      WHERE LOWER(COALESCE(l.country, '')) = LOWER(${country})
        AND l.status = 'available'
        AND l.moderation_status = 'approved'
        AND COALESCE(l.lifecycle_status, 'published') IN ('published', 'approved')
        AND COALESCE(l.stock_quantity, 1) > 0
        AND u.is_banned = FALSE
        AND COALESCE(u.is_admin_suspended, FALSE) = FALSE
        AND cardinality(l.images) > 0
        AND (
          (
            COALESCE(l.promotional_consent, FALSE) = TRUE
            AND COALESCE(l.hero_image_approved, FALSE) = TRUE
            AND COALESCE(l.hero_image_quality_score, 0) >= 85
          )
          OR EXISTS (
            SELECT 1 FROM boosts b
            WHERE b.listing_id = l.id
              AND b.payment_status = 'paid'
              AND b.expires_at > NOW()
          )
        )
      ORDER BY is_boosted DESC, l.hero_image_quality_score DESC NULLS LAST, l.updated_at DESC
      LIMIT 120
    `);
    const rows = ((res as any)?.rows ?? res) as any[];
    if (!Array.isArray(rows) || !rows.length) return [];

    const candidates = rows
      .map((r) => {
        const images = Array.isArray(r.images) ? r.images : [];
        const imageUrl = String(images[0] || "");
        if (!imageUrl) return null;
        const width = Number(r.image_width || 0);
        const height = Number(r.image_height || 0);
        const isBoosted = Boolean(r.is_boosted);
        const aiApproved =
          Boolean(r.promotional_consent)
          && Boolean(r.hero_image_approved)
          && Number(r.hero_image_quality_score || 0) >= 85;
        // Non-boosted still need known dims when present; boosted use real listing photo as-is.
        if (!isBoosted) {
          if (width > 0 && width < 1000) return null;
          if (height > 0 && height < 700) return null;
          if (!aiApproved) return null;
        }
        return {
          id: String(r.id),
          sellerId: String(r.seller_id),
          categoryId: String(r.category_id),
          title: String(r.title || "").slice(0, 80),
          imageUrl,
          price: Number(r.price),
          currency: String(r.currency || "USD"),
          quality: Number(r.hero_image_quality_score || 0),
          isBoosted,
        };
      })
      .filter(Boolean) as Array<{
      id: string;
      sellerId: string;
      categoryId: string;
      title: string;
      imageUrl: string;
      price: number;
      currency: string;
      quality: number;
      isBoosted: boolean;
    }>;

    // Boosted first, then fair daily rotation within each tier + seller/category diversity
    candidates.sort(
      (a, b) =>
        Number(b.isBoosted) - Number(a.isBoosted)
        || dailyRank(a.id) - dailyRank(b.id)
        || b.quality - a.quality,
    );

    const boostedCount = candidates.filter((c) => c.isBoosted).length;
    const limit = boostedCount >= 3 ? 6 : 4;

    const selected: typeof candidates = [];
    const sellers = new Set<string>();
    const categories = new Set<string>();

    for (const c of candidates) {
      if (selected.length >= limit) break;
      if (!c.isBoosted) continue;
      if (sellers.has(c.sellerId) || categories.has(c.categoryId)) continue;
      selected.push(c);
      sellers.add(c.sellerId);
      categories.add(c.categoryId);
    }
    for (const c of candidates) {
      if (selected.length >= limit) break;
      if (!c.isBoosted) continue;
      if (sellers.has(c.sellerId)) continue;
      selected.push(c);
      sellers.add(c.sellerId);
    }
    for (const c of candidates) {
      if (selected.length >= limit) break;
      if (c.isBoosted) continue;
      if (sellers.has(c.sellerId) || categories.has(c.categoryId)) continue;
      selected.push(c);
      sellers.add(c.sellerId);
      categories.add(c.categoryId);
    }
    for (const c of candidates) {
      if (selected.length >= limit) break;
      if (sellers.has(c.sellerId)) continue;
      selected.push(c);
      sellers.add(c.sellerId);
    }

    return selected.map((c) => {
      let priceLabel: string | null = null;
      try {
        priceLabel = new Intl.NumberFormat(undefined, {
          style: "currency",
          currency: c.currency.length === 3 ? c.currency : "USD",
          maximumFractionDigits: 2,
        }).format(c.price);
      } catch {
        priceLabel = `$${c.price.toFixed(2)}`;
      }
      return {
        id: `product-${c.id}`,
        source: "seller" as const,
        imageUrl: c.imageUrl,
        title: c.title,
        subtitle: c.isBoosted ? "" : "Discover more",
        description: c.isBoosted
          ? ""
          : "Available on Flexa Market from a verified seller.",
        buttonLabel: "Shop Now",
        targetUrl: `/listings/${c.id}`,
        countryCode: country,
        enabled: true,
        priceLabel,
        listingId: Number(c.id),
      };
    });
  } catch (err: any) {
    logger.warn({ err: err?.message }, "seller hero candidates failed");
    return [];
  }
}

function interleave(official: BannerRow[], sellers: BannerRow[]): BannerRow[] {
  const officialCap = sellers.length >= 5 ? 4 : 6;
  const officialQueue = official.slice(0, officialCap);
  const sellerQueue = [...sellers];
  const result: BannerRow[] = [];

  // Lead with a real product slide when seller inventory exists (boost-first already sorted).
  if (sellerQueue.length) {
    const lead = sellerQueue.shift();
    if (lead) result.push(lead);
  }

  while (result.length < 10 && (officialQueue.length || sellerQueue.length)) {
    const a = officialQueue.shift();
    if (a) result.push(a);
    const b = sellerQueue.shift();
    if (b && result.length < 10) result.push(b);
  }
  for (const banner of official) {
    if (result.length >= 10) break;
    if (!result.some((x) => x.id === banner.id)) result.push(banner);
  }
  return result.slice(0, 10);
}

/** GET /api/home/banners?country=&lang= */
router.get("/home/banners", async (req: Request, res: Response): Promise<void> => {
  const country = String(req.query.country || req.user?.country || "Haiti").trim() || "Haiti";
  const lang = String(req.query.lang || "en").slice(0, 2).toLowerCase();
  const cacheKey = `${musicEnabled()}|${country.toLowerCase()}|${lang}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now()) {
    res.setHeader("Cache-Control", "public, max-age=30");
    res.json({ banners: hit.banners, cached: true });
    return;
  }

  try {
    let official = await loadOfficialFromDb(country);
    if (official.length < 6) {
      const fallbacks = officialFallbacks(country, lang);
      for (const fb of fallbacks) {
        if (official.length >= 6) break;
        if (!official.some((o) => o.id === fb.id)) official.push(fb);
      }
    }
    const sellers = await loadSellerCandidates(country);
    const banners = interleave(official, sellers).filter(b => musicEnabled() ||
      !/\/music\b|Flexa Music/i.test([b.targetUrl, b.title].join(" ")));
    cache.set(cacheKey, { expires: Date.now() + CACHE_TTL_MS, banners });
    res.setHeader("Cache-Control", "public, max-age=30");
    res.json({ banners, cached: false });
  } catch (err: any) {
    logger.error({ err: err?.message }, "GET /home/banners failed");
    const banners = officialFallbacks(country, lang).filter(b => musicEnabled() || b.id !== "official-music").slice(0, 10);
    res.json({ banners, cached: false, degraded: true });
  }
});

/** Super Admin list */
router.get("/admin/home-banners", requireSuperAdmin, async (req: Request, res: Response): Promise<void> => {
  const country = req.query.country ? String(req.query.country) : null;
  try {
    const resDb = country
      ? await db.execute(sql`
          SELECT * FROM market_hero_banners
          WHERE LOWER(country_code) = LOWER(${country})
          ORDER BY sort_order ASC, id ASC
        `)
      : await db.execute(sql`SELECT * FROM market_hero_banners ORDER BY country_code, sort_order ASC, id ASC`);
    res.json({ banners: (resDb as any)?.rows ?? resDb });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to load banners" });
  }
});

router.post("/admin/home-banners", requireSuperAdmin, async (req: Request, res: Response): Promise<void> => {
  const body = req.body || {};
  const countryCode = String(body.countryCode || body.country_code || "").trim();
  const imageUrl = String(body.imageUrl || body.image_url || "").trim();
  const title = String(body.title || "").trim();
  if (!countryCode || !imageUrl || !title) {
    res.status(400).json({ error: "countryCode, imageUrl, and title are required" });
    return;
  }
  try {
    const inserted = await db.execute(sql`
      INSERT INTO market_hero_banners (
        source, image_url, title, subtitle, description, button_label, target_url,
        country_code, enabled, starts_at, expires_at, sort_order, selection_mode,
        created_by, updated_at
      ) VALUES (
        'official',
        ${imageUrl},
        ${title},
        ${String(body.subtitle || "")},
        ${String(body.description || "")},
        ${String(body.buttonLabel || body.button_label || "Shop Now")},
        ${String(body.targetUrl || body.target_url || "/search")},
        ${countryCode},
        ${body.enabled !== false},
        ${body.startsAt || body.starts_at || null},
        ${body.expiresAt || body.expires_at || null},
        ${Number(body.sortOrder ?? body.sort_order ?? 100)},
        ${String(body.selectionMode || body.selection_mode || "manual")},
        ${req.userId ?? null},
        NOW()
      )
      RETURNING *
    `);
    invalidateHomeBannerCache(countryCode);
    await db.execute(sql`
      INSERT INTO market_hero_banner_audit (banner_id, actor_id, action, details)
      VALUES (
        ${(inserted as any)?.rows?.[0]?.id ?? null},
        ${req.userId ?? null},
        'create',
        ${JSON.stringify({ title, countryCode })}
      )
    `).catch(() => undefined);
    res.status(201).json({ banner: (inserted as any)?.rows?.[0] ?? inserted });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Create failed" });
  }
});

router.patch("/admin/home-banners/:id", requireSuperAdmin, async (req: Request, res: Response): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const body = req.body || {};
  try {
    const updated = await db.execute(sql`
      UPDATE market_hero_banners SET
        image_url = COALESCE(${body.imageUrl ?? body.image_url ?? null}, image_url),
        title = COALESCE(${body.title ?? null}, title),
        subtitle = COALESCE(${body.subtitle ?? null}, subtitle),
        description = COALESCE(${body.description ?? null}, description),
        button_label = COALESCE(${body.buttonLabel ?? body.button_label ?? null}, button_label),
        target_url = COALESCE(${body.targetUrl ?? body.target_url ?? null}, target_url),
        country_code = COALESCE(${body.countryCode ?? body.country_code ?? null}, country_code),
        enabled = COALESCE(${typeof body.enabled === "boolean" ? body.enabled : null}, enabled),
        starts_at = COALESCE(${body.startsAt ?? body.starts_at ?? null}, starts_at),
        expires_at = COALESCE(${body.expiresAt ?? body.expires_at ?? null}, expires_at),
        sort_order = COALESCE(${body.sortOrder ?? body.sort_order ?? null}, sort_order),
        selection_mode = COALESCE(${body.selectionMode ?? body.selection_mode ?? null}, selection_mode),
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `);
    const banner = (updated as any)?.rows?.[0];
    if (banner?.country_code) invalidateHomeBannerCache(banner.country_code);
    else invalidateHomeBannerCache();
    res.json({ banner });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Update failed" });
  }
});

router.post("/admin/home-banners/reorder", requireSuperAdmin, async (req: Request, res: Response): Promise<void> => {
  const order = Array.isArray(req.body?.order) ? req.body.order : [];
  try {
    for (let i = 0; i < order.length; i++) {
      const id = Number(order[i]);
      if (!Number.isFinite(id)) continue;
      await db.execute(sql`UPDATE market_hero_banners SET sort_order = ${i + 1}, updated_at = NOW() WHERE id = ${id}`);
    }
    invalidateHomeBannerCache();
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Reorder failed" });
  }
});

router.post("/admin/home-banners/evaluate-listing/:id", requireSuperAdmin, async (req: Request, res: Response): Promise<void> => {
  const listingId = Number(req.params.id);
  if (!Number.isFinite(listingId)) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }
  try {
    const listing = await db.execute(sql`SELECT id, images FROM listings WHERE id = ${listingId} LIMIT 1`);
    const row = (listing as any)?.rows?.[0];
    const imageUrl = Array.isArray(row?.images) ? row.images[0] : null;
    if (!imageUrl) {
      res.status(404).json({ error: "Listing image not found" });
      return;
    }
    enqueueListingHeroImageEval(listingId, imageUrl);
    invalidateHomeBannerCache();
    res.json({ ok: true, queued: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Queue failed" });
  }
});

router.delete("/admin/home-banners/:id", requireSuperAdmin, async (req: Request, res: Response): Promise<void> => {
  const id = Number(req.params.id);
  try {
    await db.execute(sql`DELETE FROM market_hero_banners WHERE id = ${id}`);
    invalidateHomeBannerCache();
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Delete failed" });
  }
});

export function clearHomeBannerCache() {
  invalidateHomeBannerCache();
}

export default router;
