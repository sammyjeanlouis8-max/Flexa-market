/** Static legal / policy copy for native legal/[slug] screens. */

export type LegalDoc = {
  title: string;
  effectiveDate: string;
  sections: { heading: string; body: string[] }[];
};

const CONTACT = "support@flexamarket.com";
const DATE = "May 1, 2025";

export const LEGAL_DOCS: Record<string, LegalDoc> = {
  privacy: {
    title: "Privacy Policy",
    effectiveDate: "December 19, 2026",
    sections: [
      {
        heading: "Data we collect",
        body: [
          "Account data (name, email, phone, country), listings, photos, videos, messages, orders, approximate or precise location if you allow it, device identifiers, push tokens, and usage diagnostics needed to operate Flexa Market.",
          "If identity verification is requested, we also collect government ID and selfie photos. Those documents stay private and are not shown on your public profile.",
          "In this App Store / Play app, payment for physical goods and on-site services is handled by Stripe. We do not store full card numbers. Wallet, MonCash, FM Card, loans, and cash-agent tools are not offered inside this store app.",
        ],
      },
      {
        heading: "How we use data",
        body: [
          "To provide marketplace, delivery, support, fraud prevention, and account security features.",
          "To send transactional notices (orders, OTP, support). Marketing emails are optional and can be disabled in Settings → Notifications.",
          "We do not sell personal information and we do not use it for cross-app advertising tracking.",
        ],
      },
      {
        heading: "Sharing",
        body: [
          "We share data with service providers only as needed to run the platform: DigitalOcean for hosting and the database, Wasabi for file storage, Stripe for payments, Twilio for SMS codes, Resend for email, Expo for push notifications, Google Gemini for support and listing assistance, and RevenueCat with Apple or Google when a native seller subscription is purchased. Some older media URLs are still served by Cloudinary.",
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
    effectiveDate: DATE,
    sections: [
      {
        heading: "Agreement",
        body: [
          "By creating an account or using Flexa Market you agree to these Terms and our Privacy Policy and EULA.",
          "You must be of legal age in your country and provide accurate information.",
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
          "Digital catalog features (boosts, paid unlocks, wallet cashout) are blocked or unavailable in the store binary until App Store / Play billing requirements are met.",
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
    effectiveDate: DATE,
    sections: [
      {
        heading: "License",
        body: [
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
    effectiveDate: DATE,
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
          "Use in-app Report and Block controls on listings, chats, comments, reviews, music, and videos — or contact Support — for scams, prohibited items, harassment, or safety issues.",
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
    effectiveDate: DATE,
    sections: [
      {
        heading: "When refunds apply",
        body: [
          "Refunds depend on order status, delivery confirmation, and whether the item was misrepresented or not received.",
          "Open a support ticket with your order ID. Boost and digital promo purchases (when offered) are generally non-refundable.",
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
    effectiveDate: DATE,
    sections: [
      {
        heading: "Who we are",
        body: [
          "Flexa Market is a peer-to-peer marketplace for Haiti, the Caribbean, and the diaspora — with wallet, delivery, jobs, TV, and music services.",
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
