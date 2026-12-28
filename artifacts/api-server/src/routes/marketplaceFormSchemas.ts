/**
 * Shared marketplace dynamic form schema API.
 * GET /marketplace/form-schemas — list or fetch declarative schemas (no executable code).
 */
import { Router } from "express";
import {
  ALL_MARKETPLACE_FORM_SCHEMAS,
  MARKETPLACE_FORM_COVERAGE,
  MARKETPLACE_FORM_SCHEMA_VERSION,
  getMarketplaceFormSchema,
  isOfficialMarketplaceCategory,
  validateMarketplaceCategoryForm,
  type MarketplaceFormPurpose,
  type MarketplaceModule,
} from "../lib/marketplaceFormSchemas";
import { RESTAURANT_MENU_CATEGORIES } from "../lib/restaurantMenuCategoriesCatalog";
import { WHOLESALE_CATEGORIES } from "../lib/wholesaleTaxonomy";
import { BEAUTY_PRIMARY_CATEGORIES } from "../lib/beautyCategoriesCatalog";
import { AUTOPARTS_CATEGORIES } from "../lib/autopartsCategoriesCatalog";
import { SERVICES_PRIMARY_CATEGORIES } from "../lib/servicesCategoriesCatalog";

const router = Router();

const MODULES: MarketplaceModule[] = ["wholesale", "restaurant", "beauty", "services", "autoparts"];

router.get("/marketplace/form-schemas", (req, res): void => {
  const module = String(req.query.module || "").trim() as MarketplaceModule;
  const purpose = String(req.query.purpose || "").trim() as MarketplaceFormPurpose;
  const categorySlug = String(req.query.categorySlug || req.query.slug || "").trim();

  if (module && !MODULES.includes(module)) {
    res.status(400).json({ error: "Invalid module", allowed: MODULES });
    return;
  }

  if (module && categorySlug && purpose) {
    if (!isOfficialMarketplaceCategory(module, categorySlug)) {
      res.status(400).json({ error: "Unknown category", code: "UNKNOWN_CATEGORY" });
      return;
    }
    const schema = getMarketplaceFormSchema({ module, categorySlug, purpose });
    if (!schema) {
      res.status(404).json({ error: "Schema not found" });
      return;
    }
    res.json({ version: MARKETPLACE_FORM_SCHEMA_VERSION, schema });
    return;
  }

  if (module && categorySlug) {
    const schemas = ALL_MARKETPLACE_FORM_SCHEMAS.filter(
      (s) => s.module === module && s.categorySlug === categorySlug,
    );
    res.json({ version: MARKETPLACE_FORM_SCHEMA_VERSION, module, categorySlug, schemas });
    return;
  }

  if (module) {
    const schemas = ALL_MARKETPLACE_FORM_SCHEMAS.filter((s) => s.module === module);
    res.json({
      version: MARKETPLACE_FORM_SCHEMA_VERSION,
      module,
      coverage: MARKETPLACE_FORM_COVERAGE[module],
      schemaCount: schemas.length,
      categorySlugs: [...new Set(schemas.map((s) => s.categorySlug))],
    });
    return;
  }

  res.json({
    version: MARKETPLACE_FORM_SCHEMA_VERSION,
    modules: MODULES,
    coverage: MARKETPLACE_FORM_COVERAGE,
    totalSchemas: ALL_MARKETPLACE_FORM_SCHEMAS.length,
    catalogs: {
      wholesale: WHOLESALE_CATEGORIES.map((c) => ({ slug: c.slug, subcategories: c.subcategories })),
      restaurantMenu: RESTAURANT_MENU_CATEGORIES.map((c) => ({ slug: c.slug })),
      beauty: BEAUTY_PRIMARY_CATEGORIES.map((c) => ({ slug: c.slug })),
      autoparts: AUTOPARTS_CATEGORIES.map((c) => ({ slug: c.slug })),
      services: SERVICES_PRIMARY_CATEGORIES.map((c) => ({ slug: c.slug, kind: c.kind })),
    },
  });
});

router.post("/marketplace/form-schemas/validate", (req, res): void => {
  const body = req.body ?? {};
  const module = String(body.module || "").trim() as MarketplaceModule;
  const purpose = String(body.purpose || "").trim() as MarketplaceFormPurpose;
  const categorySlug = String(body.categorySlug || "").trim();
  if (!MODULES.includes(module) || !purpose || !categorySlug) {
    res.status(400).json({ error: "module, purpose, and categorySlug are required" });
    return;
  }
  const result = validateMarketplaceCategoryForm({
    module,
    categorySlug,
    purpose,
    subcategorySlug: body.subcategorySlug != null ? String(body.subcategorySlug) : null,
    attributes: body.attributes && typeof body.attributes === "object" ? body.attributes : {},
    allowedCurrencies: Array.isArray(body.allowedCurrencies)
      ? body.allowedCurrencies.map(String)
      : undefined,
  });
  res.status(result.ok ? 200 : 400).json(result);
});

export default router;
