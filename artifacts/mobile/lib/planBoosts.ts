/**
 * Home boost planner — hero slides + feed mix without inventing a second ad system.
 * Paid/active campaign eligibility stays server-side (isBoosted on listings).
 * Expired campaigns are dropped when the API clears isBoosted.
 */

type Row = {
  id: number;
  country?: string | null;
  isBoosted?: boolean;
};

/** Keep in sync with MarketplaceContext aliases — HT vs Haiti must not drop cards. */
const COUNTRY_ALIASES: Record<string, string> = {
  ht: "Haiti",
  hti: "Haiti",
  haiti: "Haiti",
  "haïti": "Haiti",
  ayiti: "Haiti",
  do: "Dominican Republic",
  dom: "Dominican Republic",
  "dominican republic": "Dominican Republic",
  "république dominicaine": "Dominican Republic",
  "republique dominicaine": "Dominican Republic",
  "república dominicana": "Dominican Republic",
  "republica dominicana": "Dominican Republic",
  dominicana: "Dominican Republic",
  us: "USA",
  usa: "USA",
  "u.s.": "USA",
  "u.s.a.": "USA",
  "united states": "USA",
  "united states of america": "USA",
  etazini: "USA",
  "états-unis": "USA",
  "etats-unis": "USA",
  "estados unidos": "USA",
};

function canonCountry(raw: string | null | undefined): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  return COUNTRY_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

function sameMarketplaceCountry(
  listingCountry: string | null | undefined,
  viewerCountry: string | null,
): boolean {
  if (viewerCountry == null) return true;
  const a = canonCountry(listingCountry);
  const b = canonCountry(viewerCountry);
  if (!a || !b) return false;
  return a === b;
}

/** Fair daily rotation so the same campaigns are not always first. */
function dayRotate<T extends { id: number }>(items: T[], dayKey: string): T[] {
  if (items.length <= 1) return items;
  let hash = 0;
  const raw = `${dayKey}:${items.map((i) => i.id).join(",")}`;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  const offset = hash % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

export function planBoosts<T extends Row>(
  featured: T[],
  feed: T[],
  country: string | null,
  hasImage: (row: T) => boolean,
  dayKey: string = new Date().toISOString().slice(0, 10),
) {
  const allowed = (p: T) => sameMarketplaceCountry(p.country, country);

  const seen = new Set<number>();

  const unique = (p: T) => {
    if (!allowed(p) || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  };

  // Only real boosted listings — never invent sponsored from ordinary products.
  const paid = dayRotate(
    [...featured, ...feed].filter((p) => p.isBoosted === true && allowed(p)),
    dayKey,
  );

  const slides = paid.filter(hasImage).filter(unique).slice(0, 3);

  seen.clear();
  slides.forEach((p) => seen.add(p.id));

  const ads = paid.filter(unique);
  const organic = feed.filter(unique);

  const rows: T[] = [];

  let a = 0;
  let o = 0;

  // ~2 sponsored slots per 10 cards (every 5th index starting at 0).
  // Excess paid campaigns stay eligible for later pages / daily rotation — not deleted.
  while (o < organic.length || a < ads.length) {
    if (rows.length % 5 === 0 && a < ads.length) {
      rows.push(ads[a++]);
    } else if (o < organic.length) {
      rows.push(organic[o++]);
    } else {
      break;
    }
  }

  return { slides, rows };
}
