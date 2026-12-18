/**
 * Shared Open Graph HTML card for WhatsApp / Facebook / iMessage / Telegram.
 * Humans are redirected to the SPA canonical URL; crawlers read the meta tags.
 */

export function escapeHtml(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function absoluteImageUrl(
  raw: string | null | undefined,
  baseUrl: string,
): string {
  let url = String(raw || "").trim();
  if (!url) return `${baseUrl}/opengraph.jpg`;
  if (url.startsWith("/")) url = `${baseUrl}${url}`;
  if (/\.svg(\?|$)/i.test(url)) return `${baseUrl}/opengraph.jpg`;
  if (url.includes("res.cloudinary.com") && url.includes("/upload/")) {
    url = url.replace("/upload/", "/upload/f_jpg,q_auto:good/");
  }
  return url;
}

export type OgCardInput = {
  title: string;
  description: string;
  image: string;
  canonicalUrl: string;
  siteName: string;
  accentColor?: string;
  type?: string;
  priceAmount?: number | string | null;
  priceCurrency?: string | null;
  locale?: string;
};

export function renderOgCardHtml(input: OgCardInput): string {
  const ogTitle = escapeHtml(input.title);
  const ogDesc = escapeHtml(input.description);
  const ogImage = escapeHtml(input.image);
  const urlSafe = escapeHtml(input.canonicalUrl);
  const site = escapeHtml(input.siteName);
  const accent = input.accentColor || "#f97316";
  const ogType = escapeHtml(input.type || "website");
  const locale = escapeHtml(input.locale || "ht_HT");
  const ogImgType = input.image.toLowerCase().includes(".png")
    ? "image/png"
    : "image/jpeg";

  const priceMeta =
    input.priceAmount != null && input.priceCurrency
      ? `
  <meta property="product:price:amount" content="${escapeHtml(String(input.priceAmount))}" />
  <meta property="product:price:currency" content="${escapeHtml(String(input.priceCurrency))}" />`
      : "";

  return `<!DOCTYPE html>
<html lang="ht">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${ogTitle} — ${site}</title>

  <meta property="og:type" content="${ogType}" />
  <meta property="og:site_name" content="${site}" />
  <meta property="og:url" content="${urlSafe}" />
  <meta property="og:title" content="${ogTitle}" />
  <meta property="og:description" content="${ogDesc}" />
  <meta property="og:image" content="${ogImage}" />
  <meta property="og:image:secure_url" content="${ogImage}" />
  <meta property="og:image:type" content="${ogImgType}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${ogTitle}" />
  <meta property="og:locale" content="${locale}" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${ogTitle}" />
  <meta name="twitter:description" content="${ogDesc}" />
  <meta name="twitter:image" content="${ogImage}" />

  <meta name="description" content="${ogDesc}" />${priceMeta}

  <meta http-equiv="refresh" content="0;url=${urlSafe}" />
  <script>window.location.replace("${urlSafe}");</script>
</head>
<body style="margin:0;padding:2rem;font-family:system-ui,sans-serif;background:#fff;color:#111;text-align:center">
  <p style="color:#aaa;font-size:13px;margin-bottom:12px">Ap redirijé ou sou ${site}…</p>
  <a href="${urlSafe}" style="color:${accent};font-size:20px;font-weight:700;text-decoration:none;display:block">
    ${ogTitle}
  </a>
  <p style="color:#555;font-size:15px;margin-top:8px">${ogDesc}</p>
</body>
</html>`;
}

export function requestBaseUrl(req: { get: (h: string) => string | undefined }): string {
  const host = req.get("host") ?? "flexamarket.com";
  const protocol = host.startsWith("localhost") ? "http" : "https";
  return `${protocol}://${host}`;
}
