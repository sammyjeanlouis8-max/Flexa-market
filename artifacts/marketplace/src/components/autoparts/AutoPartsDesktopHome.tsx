/**
 * Flexa Auto Parts — Desktop Pro Max 2027 home (compact Amazon-style architecture).
 * Wired to marketplace routing + real API data (no fake inventory).
 */
import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Bell,
  Camera,
  Car,
  ChevronRight,
  Heart,
  Menu,
  Package,
  ScanBarcode,
  ScanSearch,
  Search,
  ShoppingCart,
  User,
} from "lucide-react";
import type { AutopartsListing } from "@/lib/autopartsApi";
import "./autoparts-desktop.css";

export type ApDesktopCategory = {
  id: string;
  name: string;
  imageUrl: string;
  href: string;
};

export type ApDesktopVehicle = {
  year: string;
  make: string;
  model: string;
  engine: string;
};

type Props = {
  logoUrl?: string;
  bannerUrl: string;
  categories: ApDesktopCategory[];
  products: AutopartsListing[];
  vehicleOptions: Record<keyof ApDesktopVehicle, string[]>;
  favoriteIds: number[];
  onFavorite: (id: number) => void;
  formatPrice: (listing: AutopartsListing) => string;
  loadingProducts?: boolean;
  retryProducts?: () => void;
  /** Parent loads dependent model options when make changes. */
  onVehicleMakeChange?: (make: string) => void;
};

const NAV: Array<{ labelKey: string; fallback: string; href: string; page: string }> = [
  { labelKey: "autoparts.tabHome", fallback: "Home", href: "/autoparts", page: "home" },
  { labelKey: "autoparts.tabProducts", fallback: "Shop Parts", href: "/autoparts/categories", page: "products" },
  { labelKey: "autoparts.tabGarage", fallback: "Find by Vehicle", href: "/autoparts/garage", page: "garage" },
  { labelKey: "autoparts.smartScan", fallback: "Smart Scan", href: "/smart-scan", page: "smart-scan" },
  { labelKey: "autoparts.tabStores", fallback: "Stores", href: "/autoparts/stores", page: "stores" },
  { labelKey: "autoparts.tabRequest", fallback: "Part Request", href: "/autoparts/request", page: "requests" },
];

export function AutoPartsDesktopHome({
  logoUrl = "/flexa-logo-v2.png",
  bannerUrl,
  categories,
  products,
  vehicleOptions,
  favoriteIds,
  onFavorite,
  formatPrice,
  loadingProducts,
  retryProducts,
  onVehicleMakeChange,
}: Props) {
  const { t } = useTranslation();
  const [location, setLocation] = useLocation();
  const [query, setQuery] = useState("");
  const [vehicle, setVehicle] = useState<ApDesktopVehicle>({
    year: "",
    make: "",
    model: "",
    engine: "",
  });

  const activePage = useMemo(() => {
    if (location.startsWith("/autoparts/categories") || location.startsWith("/autoparts/product/")) return "products";
    if (location.startsWith("/autoparts/garage")) return "garage";
    if (location.startsWith("/smart-scan")) return "smart-scan";
    if (location.startsWith("/autoparts/stores") || location.startsWith("/autoparts/store/")) return "stores";
    if (location.startsWith("/autoparts/request")) return "requests";
    return "home";
  }, [location]);

  function updateVehicle(key: keyof ApDesktopVehicle, value: string) {
    const fields: (keyof ApDesktopVehicle)[] = ["year", "make", "model", "engine"];
    const next = { ...vehicle, [key]: value };
    fields.slice(fields.indexOf(key) + 1).forEach((field) => {
      next[field] = "";
    });
    setVehicle(next);
    if (key === "make") onVehicleMakeChange?.(value);
  }

  function goFindParts() {
    const params = new URLSearchParams();
    if (vehicle.make) params.set("make", vehicle.make);
    if (vehicle.model) params.set("model", vehicle.model);
    if (vehicle.year) params.set("year", vehicle.year);
    if (vehicle.engine) params.set("engine", vehicle.engine);
    const qs = params.toString();
    setLocation(qs ? `/autoparts/categories?${qs}` : "/autoparts/garage");
  }

  function goSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const q = query.trim();
    setLocation(q ? `/autoparts/categories?q=${encodeURIComponent(q)}` : "/autoparts/categories");
  }

  const sidebarCats = categories.slice(0, 14);
  const gridCats = categories.slice(0, 10);

  return (
    <div className="ap-desktop" data-testid="autoparts-desktop-home">
      <header className="ap-header">
        <Link href="/" className="ap-brand" aria-label="Flexa Market">
          <img src={logoUrl} alt="Flexa Market" />
        </Link>
        <div className="ap-brand-divider" />
        <Link href="/autoparts" className="ap-module-brand">
          <Car size={30} />
          <div>
            <strong>{t("nav.flexaAutoparts", { defaultValue: "Auto Parts" })}</strong>
            <small>{t("autoparts.brandLine", { defaultValue: "Parts · Accessories · Experts" })}</small>
          </div>
        </Link>

        <form className="ap-search" onSubmit={goSearch}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("autoparts.searchPlaceholder", {
              defaultValue: "Search parts, OEM number, brand...",
            })}
            aria-label={t("buttons.search", { defaultValue: "Search" })}
            data-testid="autoparts-search-input"
          />
          <button type="submit" aria-label={t("buttons.search", { defaultValue: "Search" })}>
            <Search size={18} />
          </button>
        </form>

        <div className="ap-header-actions">
          <Link href="/autoparts/merchant" className="ap-mobile-account" data-testid="autoparts-mobile-account" aria-label={t("nav.myAccount", { defaultValue: "My Account" })}>
            <User size={19} />
            <span>{t("nav.myAccount", { defaultValue: "My Account" })}</span>
          </Link>
          <Link href="/autoparts/orders">
            <Package size={19} />
            <span>{t("autoparts.trackOrder", { defaultValue: "Track Order" })}</span>
          </Link>
          <Link href="/autoparts/favorites" data-testid="autoparts-favorites">
            <Heart size={19} />
            <span>{t("autoparts.tabFavorites", { defaultValue: "Favorites" })}</span>
          </Link>
          <Link href="/autoparts/cart">
            <ShoppingCart size={19} />
            <span>{t("nav.cart", { defaultValue: "Cart" })}</span>
          </Link>
          <Link href="/notifications" aria-label={t("nav.notifications", { defaultValue: "Notifications" })}>
            <Bell size={19} />
          </Link>
        </div>
      </header>

      <nav className="ap-navigation" aria-label="Flexa Auto Parts">
        <Link href="/autoparts/categories" className="ap-all-categories">
          <Menu size={17} />
          {t("autoparts.allCategories", { defaultValue: "All Categories" })}
        </Link>
        {NAV.map((item) => (
          <Link
            key={item.page}
            href={item.href}
            className={activePage === item.page ? "active" : ""}
          >
            {t(item.labelKey, { defaultValue: item.fallback })}
          </Link>
        ))}
        <Link href="/messages">{t("nav.messages", { defaultValue: "Messages" })}</Link>
        <Link href="/autoparts/merchant" className="ap-btn ap-primary ap-seller">
          <User size={16} />
          {t("nav.myAccount", { defaultValue: "My Account" })}
        </Link>
      </nav>

      <div className="ap-layout">
        <aside className="ap-sidebar">
          {sidebarCats.map((category) => (
            <Link key={category.id} href={category.href}>
              <img src={category.imageUrl} alt="" loading="lazy" />
              <span>{category.name}</span>
              <ChevronRight size={15} />
            </Link>
          ))}
          <Link href="/autoparts/categories" className="ap-view-all">
            {t("autoparts.viewAllCategories", { defaultValue: "View All Categories" })}
            <ChevronRight size={15} />
          </Link>
        </aside>

        <main className="ap-main">
          <section className="ap-hero" data-testid="autoparts-hero">
            <img className="ap-hero-image" src={bannerUrl} alt="" />
            <div className="ap-hero-content">
              <span className="ap-tag">
                {t("autoparts.marketplaceTag", { defaultValue: "Auto Parts Marketplace" })}
              </span>
              <h1>
                {t("autoparts.heroTitleDesktop", { defaultValue: "Find the Right Part" })}
                <br />
                <span>{t("autoparts.heroTitleAccent", { defaultValue: "for Your Vehicle" })}</span>
              </h1>
              <p>
                {t("autoparts.heroDesktopSub", {
                  defaultValue: "Original · OEM · Aftermarket · Trusted Sellers",
                })}
              </p>
              <Link href="/autoparts/categories" className="ap-btn ap-primary" data-testid="autoparts-explore-parts">
                {t("autoparts.shopNow", { defaultValue: "Shop Now" })}
                <ChevronRight size={15} />
              </Link>
            </div>
          </section>

          <div className="ap-tools">
            <section className="ap-garage" data-testid="autoparts-shop-by-vehicle">
              <h3>
                <Car size={19} />
                {t("autoparts.garageFindParts", {
                  defaultValue: "My Garage – Find Compatible Parts",
                })}
              </h3>
              <div className="ap-vehicle-fields">
                {(["year", "make", "model", "engine"] as const).map((field, index, fields) => (
                  <select
                    key={field}
                    aria-label={field}
                    value={vehicle[field]}
                    disabled={index > 0 && !vehicle[fields[index - 1]]}
                    onChange={(e) => updateVehicle(field, e.target.value)}
                    data-testid={`autoparts-vehicle-${field}`}
                  >
                    <option value="">
                      {t(`autoparts.vehicle${field[0].toUpperCase()}${field.slice(1)}`, {
                        defaultValue: field.charAt(0).toUpperCase() + field.slice(1),
                      })}
                    </option>
                    {(vehicleOptions[field] || []).map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                ))}
                <button
                  type="button"
                  className="ap-btn ap-primary"
                  disabled={!vehicle.year || !vehicle.make || !vehicle.model}
                  onClick={goFindParts}
                  data-testid="autoparts-find-parts"
                >
                  {t("autoparts.findParts", { defaultValue: "Find Parts" })}
                </button>
              </div>
            </section>

            <div className="ap-smart-tools" data-testid="autoparts-scan-actions">
              <Link href="/smart-scan?mode=photo&module=autoparts">
                <Camera size={24} />
                {t("autoparts.searchByPhoto", { defaultValue: "Photo Search" })}
              </Link>
              <Link href="/smart-scan?mode=code&module=autoparts">
                <ScanBarcode size={24} />
                {t("autoparts.scanBarcodeQr", { defaultValue: "Barcode/QR" })}
              </Link>
              <Link href="/smart-scan?mode=manual&module=autoparts">
                <ScanSearch size={24} />
                {t("autoparts.oemSearch", { defaultValue: "OEM Search" })}
              </Link>
            </div>
          </div>

          <section className="ap-section">
            <div className="ap-section-heading">
              <h2>{t("autoparts.shopByCategory", { defaultValue: "Shop by Category" })}</h2>
              <Link href="/autoparts/categories">
                {t("autoparts.seeAll", { defaultValue: "View All" })} <ChevronRight size={14} />
              </Link>
            </div>
            <div className="ap-category-grid">
              {gridCats.map((category) => (
                <Link className="ap-category-card" key={category.id} href={category.href}>
                  <img src={category.imageUrl} alt={category.name} loading="lazy" />
                  <span>{category.name}</span>
                </Link>
              ))}
            </div>
          </section>

          <section className="ap-section">
            <div className="ap-section-heading">
              <h2>{t("autoparts.featuredParts", { defaultValue: "Featured Auto Parts" })}</h2>
              <Link href="/autoparts/categories">
                {t("autoparts.seeAll", { defaultValue: "View All" })} <ChevronRight size={14} />
              </Link>
            </div>
            {loadingProducts ? (
              <div className="ap-empty">{t("common.loading", { defaultValue: "Loading…" })}</div>
            ) : retryProducts ? (
              <div className="ap-empty" role="alert">
                {t("autoparts.loadError", { defaultValue: "Could not load parts." })}{" "}
                <button type="button" onClick={retryProducts}>{t("common.retry", { defaultValue: "Retry" })}</button>
              </div>
            ) : products.length === 0 ? (
              <div className="ap-empty" data-testid="autoparts-products-empty">
                {t("autoparts.emptyProductsBody", { defaultValue: "No parts available." })}
              </div>
            ) : (
              <div className="ap-product-grid">
                {products.map((product) => {
                  const fav = favoriteIds.includes(product.id);
                  const img =
                    product.imageUrl
                    || product.imageUrls?.[0]
                    || "/autoparts/hero/parts-banner.jpg";
                  return (
                    <article className="ap-product-card" key={product.id} data-testid={`autoparts-product-${product.id}`}>
                      <button
                        type="button"
                        className="ap-favorite"
                        aria-label={t("autoparts.tabFavorites", { defaultValue: "Favorites" })}
                        aria-pressed={fav}
                        onClick={() => onFavorite(product.id)}
                      >
                        <Heart size={17} fill={fav ? "currentColor" : "none"} />
                      </button>
                      <Link className="ap-product-image" href={`/autoparts/product/${product.id}`}>
                        <img src={img} alt={product.title} loading="lazy" />
                      </Link>
                      <div className="ap-product-info">
                        <small>{product.store?.name || product.brand || "—"}</small>
                        <h3>{product.title}</h3>
                        <strong>{formatPrice(product)}</strong>
                        <span className="ap-stock">
                          {(product.stockQuantity ?? 0) > 0
                            ? t("autoparts.inStock", { defaultValue: "In stock" })
                            : t("autoparts.outOfStock", { defaultValue: "Out of stock" })}
                        </span>
                        <Link className="ap-btn ap-outline" href={`/autoparts/product/${product.id}`}>
                          {t("autoparts.viewDetails", { defaultValue: "View Details" })}
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}

export default AutoPartsDesktopHome;
