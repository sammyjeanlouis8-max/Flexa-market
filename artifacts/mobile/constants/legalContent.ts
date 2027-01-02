/** Static legal / policy copy for native legal/[slug] screens. */

export type LegalDoc = {
  title: string;
  effectiveDate: string;
  sections: { heading: string; body: string[] }[];
};

const CONTACT = "support@flexamarket.com";
const DATE = "May 1, 2025";
export const APPLE_STANDARD_EULA = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";

export const LEGAL_DOCS: Record<string, LegalDoc> = {
  privacy: {
    title: "Privacy Policy",
    effectiveDate: "December 22, 2026",
    sections: [
      {
        heading: "Data we collect",
        body: [
          "We collect account details, delivery addresses, listings, uploaded photos and videos, chats, voice messages, support requests, orders and purchase history. We also process device identifiers, push tokens, searches, favorites, listing views and interactions with promoted content.",
          "We use your selected area to show local results. With permission, we can use precise location for maps and nearby results. When you choose live location sharing, the recipient can see your position.",
          "If identity verification is requested, we also collect government ID and selfie photos. Those documents stay private and are not shown on your public profile.",
          "In this App Store / Play app, payment for physical goods and on-site services is handled by Stripe. We do not store full card numbers. Wallet, MonCash, FM Card, loans, and cash-agent tools are not offered inside this store app.",
        ],
      },
      {
        heading: "How we use data",
        body: [
          "We use this information to complete orders and deliveries, personalize listings, manage promotions, provide support, prevent fraud and secure accounts.",
          "To send transactional notices (orders, OTP, support). Marketing emails are optional and can be disabled in Settings → Notifications.",
          "We do not sell personal information and we do not use it for cross-app advertising tracking.",
        ],
      },
      {
        heading: "Sharing",
        body: [
          "DigitalOcean provides hosting and database services. We use Wasabi for files and may serve older media through Cloudinary. Resend delivers email. Where SMS verification is enabled, Twilio delivers those codes. Expo uses a device token to deliver notifications.",
          "Stripe processes payments for physical goods and in-person services. For store purchases, Apple or Google processes the payment. RevenueCat processes account and transaction identifiers, product IDs and purchase status to verify purchases and restore subscription access.",
          "When enabled, Sentry processes crash reports, technical diagnostics and an account identifier when supplied to help resolve errors.",
          "Google Gemini can process relevant text or images for AI-assisted support, translations, listing tools and content review.",
          "We may disclose information when required by law or to protect users from fraud or abuse.",
        ],
      },
      {
        heading: "Your rights",
        body: [
          "You may access or update profile data, or delete your account in Settings or at flexamarket.com/delete-account. Accounts are for adults 18 and older.",
          `Questions: ${CONTACT}`,
        ],
      },
    ],
  },
  terms: {
    title: "Terms of Service",
    effectiveDate: "December 22, 2026",
    sections: [
      {
        heading: "Agreement",
        body: [
          "By creating an account or using Flexa Market you agree to these Terms and our Privacy Policy and EULA.",
          "You must be at least 18 and of legal age in your country to create an account. Provide accurate information.",
        ],
      },
      {
        heading: "Marketplace rules",
        body: [
          "Sellers are responsible for listings, pricing, inventory, and legal compliance. Prohibited items are not allowed.",
          "Buyers must pay for confirmed orders. Flexa may cancel fraudulent or abusive activity.",
        ],
      },
      {
        heading: "Fees & payments",
        body: [
          "Platform commissions and delivery fees for physical goods / on-site services are shown before you confirm. Stripe processes those payments in this app.",
          "Basic, Business and Professional are optional monthly seller subscriptions. Basic supports 15 active marketplace listings. Business supports 3 and adds five seller modules. Professional includes those modules and supports 100 active listings.",
          "Your store account is charged at the price displayed when you confirm. Plans renew monthly until canceled. Manage or cancel in your Apple Account or Google Play subscription settings. Use Restore Purchases on the subscription screen to recover eligible subscription access.",
          "Video Boost is a separate, one-time purchase for 1 or 7 days. It does not renew. Apple processes iOS in-app purchases and Google Play processes Android store purchases.",
        ],
      },
      {
        heading: "Liability",
        body: [
          "Flexa Market is a platform connecting users. We are not a party to every transaction and limit liability to the maximum extent permitted by law.",
          `Contact: ${CONTACT}`,
        ],
      },
    ],
  },
  eula: {
    title: "End User License Agreement (EULA)",
    effectiveDate: "December 22, 2026",
    sections: [
      {
        heading: "License",
        body: [
          "For apps obtained through the App Store, the Apple Standard EULA governs the software license. Flexa Market’s community and service rules apply to your account.",
          "Flexa grants you a personal, non-exclusive, non-transferable license to use the Flexa Market mobile apps and website.",
          "You may not reverse engineer, scrape at scale, or misuse the service for spam, fraud, or illegal activity.",
        ],
      },
      {
        heading: "Acceptable use",
        body: [
          "No harassment, scams, counterfeit goods, weapons, controlled substances, or content that violates law or community guidelines.",
          "We may suspend or ban accounts that violate this EULA.",
        ],
      },
      {
        heading: "Updates & termination",
        body: [
          "We may update the apps and these terms. Continued use after notice constitutes acceptance.",
          "You may stop using the app and delete your account at any time.",
        ],
      },
    ],
  },
  cookies: {
    title: "Cookie Policy",
    effectiveDate: DATE,
    sections: [
      {
        heading: "What we use",
        body: [
          "Essential cookies/local storage keep you signed in and remember language, country, and cart state.",
          "Analytics cookies (where enabled) help us understand traffic and improve reliability.",
        ],
      },
      {
        heading: "Control",
        body: [
          "You can clear app storage or browser cookies anytime. Some features require essential storage to function.",
        ],
      },
    ],
  },
  "community-guidelines": {
    title: "Community Guidelines",
    effectiveDate: "December 22, 2026",
    sections: [
      {
        heading: "Be respectful",
        body: [
          "Treat buyers, sellers, drivers, and support agents with respect. No hate speech or threats.",
        ],
      },
      {
        heading: "Honest listings",
        body: [
          "Describe products accurately with real photos. Do not impersonate brands or other users.",
        ],
      },
      {
        heading: "Report problems",
        body: [
          "Use in-app Report and Block controls on listings, chats, comments, reviews and videos — or contact Support — for scams, prohibited items, harassment, or safety issues.",
        ],
      },
      {
        heading: "Blocking",
        body: [
          "You can block other users so you no longer see their messages or content. Blocking does not delete past reports; moderators still review flagged material.",
        ],
      },
    ],
  },
  "refund-policy": {
    title: "Refund Policy",
    effectiveDate: "December 22, 2026",
    sections: [
      {
        heading: "When refunds apply",
        body: [
          "Refunds depend on order status, delivery confirmation, and whether the item was misrepresented or not received.",
          "Open a support ticket with your order ID. For Video Boost or subscription purchases billed by Apple or Google, request a refund through the store that billed you. Stopping a promotion does not issue a wallet credit for an in-app purchase.",
        ],
      },
    ],
  },
  "seller-policy": {
    title: "Seller Policy",
    effectiveDate: DATE,
    sections: [
      {
        heading: "Seller responsibilities",
        body: [
          "Keep listings accurate, fulfill orders promptly, and communicate with buyers.",
          "Platform commission (typically 7%) is deducted per sale unless a promo applies.",
        ],
      },
    ],
  },
  safety: {
    title: "Safety Center",
    effectiveDate: DATE,
    sections: [
      {
        heading: "Stay safe",
        body: [
          "Meet in public places for local pickup when possible. Never share OTPs or passwords.",
          "Report suspicious users via Support or Report Abuse.",
        ],
      },
    ],
  },
  "data-deletion": {
    title: "Data Deletion",
    effectiveDate: DATE,
    sections: [
      {
        heading: "How to request deletion",
        body: [
          "Use Settings → Security → Delete account, or visit Delete Account in the app.",
          "Personal data is anonymized; some transaction records may be retained for legal/tax obligations.",
          "Identity and verification documents are deleted. Documents attached to an approved or active loan are kept until it is closed.",
        ],
      },
    ],
  },
  accessibility: {
    title: "Accessibility",
    effectiveDate: DATE,
    sections: [
      {
        heading: "Our commitment",
        body: [
          "We aim to make Flexa Market usable with larger text, screen readers, and clear contrast.",
          `Feedback: ${CONTACT}`,
        ],
      },
    ],
  },
  about: {
    title: "About Flexa Market",
    effectiveDate: "December 22, 2026",
    sections: [
      {
        heading: "Who we are",
        body: [
          "Flexa Market connects buyers and sellers with local shops, restaurants, wholesalers and service providers. Availability depends on your location.",
          `Support: ${CONTACT}`,
        ],
      },
    ],
  },
};

export function resolveLegalSlug(slug: string | undefined): LegalDoc | null {
  if (!slug) return null;
  const key = slug.toLowerCase().replace(/\.html$/, "");
  const aliases: Record<string, string> = {
    "privacy-policy": "privacy",
    "terms-of-service": "terms",
    tos: "terms",
    "end-user-license": "eula",
    "end-user-license-agreement": "eula",
    guidelines: "community-guidelines",
    refund: "refund-policy",
    seller: "seller-policy",
    delete: "data-deletion",
  };
  const resolved = aliases[key] || key;
  return LEGAL_DOCS[resolved] ?? null;
}
