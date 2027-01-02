import { Link } from "wouter";
import { ArrowLeft, Shield, Mail } from "lucide-react";
import { useTranslation } from "react-i18next";

const CONTACT_EMAIL = "support@flexamarket.com";
const EFFECTIVE_DATE = "December 22, 2026";
const APP_NAME = "FLEXA MARKET";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="text-xl font-bold text-foreground mb-3 flex items-center gap-2">
        <span className="inline-block w-1 h-5 rounded-full bg-primary shrink-0" />
        {title}
      </h2>
      <div className="text-sm text-muted-foreground leading-relaxed space-y-2 pl-3">
        {children}
      </div>
    </section>
  );
}

function Li({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-primary/60 shrink-0" />
      <span>{children}</span>
    </li>
  );
}

export default function PrivacyPolicy() {
  const { t } = useTranslation();

  const toc = [
    { id: "data-collection", label: "Data We Collect" },
    { id: "user-accounts", label: "User Accounts" },
    { id: "seller-accounts", label: "Seller Accounts" },
    { id: "payments", label: "Payments & Transactions" },
    { id: "messages", label: "Messages & Chat" },
    { id: "location", label: "Location Usage" },
    { id: "cookies", label: "Cookies & Tracking" },
    { id: "data-sharing", label: "Data Sharing" },
    { id: "user-rights", label: "Your Rights" },
    { id: "data-retention", label: "Data Retention" },
    { id: "account-deletion", label: "Account Deletion" },
    { id: "children", label: "Children's Privacy" },
    { id: "changes", label: "Policy Changes" },
    { id: "contact", label: "Contact Us" },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 pb-20">
      {/* Back button */}
      <Link href="/">
        <button className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6">
          <ArrowLeft className="h-4 w-4" />
          {t("buttons.back", { defaultValue: "Back" })}
        </button>
      </Link>

      {/* Header */}
      <div className="rounded-2xl bg-gradient-to-br from-primary/10 to-primary/5 border border-primary/20 p-6 mb-8">
        <div className="flex items-center gap-3 mb-3">
          <div className="p-2.5 rounded-xl bg-primary/15">
            <Shield className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-foreground">Privacy Policy</h1>
            <p className="text-sm text-muted-foreground">{APP_NAME}</p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Effective date:</strong> {EFFECTIVE_DATE}
          {" · "}
          <strong className="text-foreground">Last updated:</strong> {EFFECTIVE_DATE}
        </p>
        <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
          {APP_NAME} ("we," "us," or "our") is committed to protecting your personal information.
          This Privacy Policy explains how we collect, use, share, and protect your data when you
          use our marketplace platform, mobile apps, and related services (collectively, the "Service").
        </p>
      </div>

      <div className="grid md:grid-cols-[220px_1fr] gap-8">
        {/* Table of contents — sticky on desktop */}
        <aside className="hidden md:block">
          <div className="sticky top-20 rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Contents</p>
            <nav className="space-y-1.5">
              {toc.map((item, i) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors py-0.5"
                >
                  <span className="text-xs text-muted-foreground/60 w-4 shrink-0">{i + 1}.</span>
                  {item.label}
                </a>
              ))}
            </nav>
          </div>
        </aside>

        {/* Main content */}
        <main className="space-y-10">

          <Section id="data-collection" title="1. Data We Collect">
            <p>We collect information you provide directly, automatically, or from third parties:</p>
            <ul className="space-y-1.5 mt-2">
              <Li><strong className="text-foreground">Identity data:</strong> full name, username, profile photo, date of birth.</Li>
              <Li><strong className="text-foreground">Contact data:</strong> email address, phone number, country.</Li>
              <Li><strong className="text-foreground">Location data:</strong> city, region, country; optional precise GPS coordinates for nearby listings.</Li>
              <Li><strong className="text-foreground">Listing data:</strong> product titles, descriptions, images, videos, prices, and categories you post.</Li>
              <Li><strong className="text-foreground">Transaction data:</strong> purchase history, payment status, delivery status, and payout records.</Li>
              <Li><strong className="text-foreground">Communication data:</strong> messages, photos, videos, and voice notes exchanged between buyers and sellers, plus support conversations.</Li>
              <Li><strong className="text-foreground">Photos, camera, and microphone:</strong> listing photos and videos, profile photos, chat media, and identity photos when verification is requested.</Li>
              <Li><strong className="text-foreground">Device & technical data:</strong> IP address, browser or app type, device identifiers, operating system, language preference, and push notification tokens.</Li>
              <Li><strong className="text-foreground">Usage data:</strong> pages viewed, search queries, listing clicks, boost impressions, and approximate visit analytics.</Li>
              <Li><strong className="text-foreground">Verification data:</strong> OTP-verified phone number; government ID and selfie if identity verification is requested.</Li>
            </ul>
          </Section>

          <Section id="user-accounts" title="2. User Accounts">
            <p>When you create an account, we collect your name, email address, phone number, and country. We use this information to:</p>
            <ul className="space-y-1.5 mt-2">
              <Li>Authenticate your identity and secure your account with OTP phone verification.</Li>
              <Li>Personalize your marketplace experience (country-based listings, language preference).</Li>
              <Li>Send transactional notifications: new messages, order updates, boost status, security alerts.</Li>
              <Li>Use searches, favorites, purchases and listing views to personalize results. Measure views and clicks on promoted content. Process messages, voice notes and support requests to provide communication features.</Li>
              <Li>Use delivery addresses to fulfill orders and the selected area to show nearby listings. With permission, use precise location for maps or share it with the intended recipient when you start live sharing.</Li>
              <Li>Enforce our community standards and detect fraudulent or suspicious activity.</Li>
              <Li>Calculate and display a risk score visible only to platform administrators.</Li>
            </ul>
            <p className="mt-2">
              Your password is hashed using a cryptographic algorithm and is never stored in plain text.
              We do not have access to your password. If you use phone-based OTP login, no password is stored.
            </p>
          </Section>

          <Section id="seller-accounts" title="3. Seller Accounts">
            <p>Sellers have access to additional features and share additional data:</p>
            <ul className="space-y-1.5 mt-2">
              <Li><strong className="text-foreground">Payout information:</strong> Stripe Connect or bank payout details used to pay sellers. Card numbers are handled by Stripe. We do not store full card numbers.</Li>
              <Li><strong className="text-foreground">Listing analytics:</strong> view count, favorite count, share count, and boost impression data.</Li>
              <Li><strong className="text-foreground">Subscription plan:</strong> Basic, Business or Professional, including renewal status and the payment provider used.</Li>
              <Li><strong className="text-foreground">Vendor identity:</strong> store name, verified badge status, seller rating and reviews submitted by buyers.</Li>
              <Li><strong className="text-foreground">Referral codes:</strong> your unique referral link and referral activity (who signed up, bonus earned).</Li>
            </ul>
            <p className="mt-2">
              Payout account details are never displayed publicly and are used solely for processing approved withdrawals.
            </p>
          </Section>

          <Section id="payments" title="4. Payments & Transactions">
            <p>We process payments through the following providers:</p>
            <ul className="space-y-1.5 mt-2">
              <Li><strong className="text-foreground">Stripe:</strong> card payments for physical goods and on-site services, seller payouts and website subscription billing where offered. Stripe stores and processes card data directly. We never receive or store raw card numbers. Stripe's privacy policy applies.</Li>
              <Li><strong className="text-foreground">Store apps:</strong> the iOS and Android apps do not offer wallet balance, MonCash checkout, FM Card, loans, or cash-agent tools.</Li>
              <Li><strong className="text-foreground">Website:</strong> flexamarket.com may offer additional payment methods that are not available inside the store apps. Those website payments are covered by this policy when you use them.</Li>
              <Li><strong className="text-foreground">Order records:</strong> we store payment status, amounts, and delivery confirmation for accounting, fraud prevention, and dispute resolution.</Li>
            </ul>
            <p className="mt-2">
              All financial transactions are logged for fraud prevention, regulatory compliance, and dispute resolution.
              We retain payment records for up to 7 years where tax or accounting rules require it.
            </p>
          </Section>

          <Section id="messages" title="5. Messages & Chat">
            <p>
              The {APP_NAME} platform includes a real-time messaging system between buyers and sellers.
              Messages are stored on our servers to provide conversation history and are accessible to
              both parties in the conversation.
            </p>
            <ul className="space-y-1.5 mt-2">
              <Li>Messages are stored to allow conversation history across sessions and devices.</Li>
              <Li>Administrators may access messages when investigating reported abuse, fraud, or safety violations.</Li>
              <Li>You may send text messages, images, short videos, and voice messages between buyers and sellers.</Li>
              <Li>Do not share sensitive personal information (passwords, full payment card numbers) via messages.</Li>
              <Li>AI support chat is available. Conversation text may be sent to our AI provider to generate a reply.</Li>
            </ul>
          </Section>

          <Section id="location" title="6. Location Usage">
            <p>
              {APP_NAME} uses location data to show you relevant local listings and to enforce country-based content filtering.
            </p>
            <ul className="space-y-1.5 mt-2">
              <Li><strong className="text-foreground">Country selection:</strong> required at signup. You may change your country once every 30 days, subject to re-verification.</Li>
              <Li><strong className="text-foreground">City/region:</strong> optional. Used to display listings near you and to target boosted ads by geography.</Li>
              <Li><strong className="text-foreground">Precise GPS:</strong> only used if you explicitly grant location permission in your browser or app. Used for proximity sorting of nearby listings.</Li>
              <Li><strong className="text-foreground">IP geolocation:</strong> your approximate location may be inferred from your IP address for fraud detection and content localization.</Li>
            </ul>
            <p className="mt-2">
              You can disable precise location access in your device or browser settings at any time.
              Disabling location access does not affect your ability to use the platform.
            </p>
          </Section>

          <Section id="cookies" title="7. Cookies & Tracking">
            <p>We use the following technologies to operate and improve the Service:</p>
            <ul className="space-y-1.5 mt-2">
              <Li><strong className="text-foreground">Session tokens:</strong> JWT tokens stored in <code className="bg-muted px-1 py-0.5 rounded text-xs">localStorage</code> to keep you signed in.</Li>
              <Li><strong className="text-foreground">Theme preference:</strong> dark/light mode is saved locally in <code className="bg-muted px-1 py-0.5 rounded text-xs">localStorage</code>.</Li>
              <Li><strong className="text-foreground">Language preference:</strong> stored in your account and locally for fast rendering.</Li>
              <Li><strong className="text-foreground">Analytics:</strong> we collect visit and usage statistics, including approximate location from IP address, to operate and improve the platform.</Li>
              <Li><strong className="text-foreground">Push notifications:</strong> if you allow notifications, we store a device push token so we can send order, message, and account alerts.</Li>
              <Li><strong className="text-foreground">Stripe:</strong> Stripe may set cookies for fraud detection when you complete a payment.</Li>
            </ul>
            <p className="mt-2">
              We do not use third-party advertising cookies. We do not sell personal information. We do not use data for cross-app advertising tracking.
            </p>
          </Section>

          <Section id="data-sharing" title="8. Data Sharing">
            <p>We do not sell your personal information. We may share data with:</p>
            <ul className="space-y-1.5 mt-2">
              <Li><strong className="text-foreground">Payment processors:</strong> Stripe, for card payments and seller payouts.</Li>
              <Li><strong className="text-foreground">Store payments:</strong> Apple or Google handles in-app purchases. RevenueCat processes account and transaction identifiers, product IDs and purchase status to verify Video Boost purchases and subscriptions and restore access.</Li>
              <Li><strong className="text-foreground">Diagnostics:</strong> when enabled, Sentry receives crash reports, technical diagnostics and an account ID when supplied to investigate errors.</Li>
              <Li><strong className="text-foreground">Notifications:</strong> Resend delivers email, including account verification codes. Where SMS verification is enabled, Twilio delivers those messages.</Li>
              <Li><strong className="text-foreground">Hosting and database:</strong> DigitalOcean App Platform and DigitalOcean PostgreSQL.</Li>
              <Li><strong className="text-foreground">File storage:</strong> Wasabi, for listing photos, videos and private verification documents. Cloudinary may serve older media.</Li>
              <Li><strong className="text-foreground">Push delivery:</strong> Expo push notification service, using the device token needed to deliver alerts.</Li>
              <Li><strong className="text-foreground">AI services:</strong> Google Gemini, for support replies, translation, listing assistance, and image understanding. Relevant text and images may be sent to Google to provide these features or review content.</Li>
              <Li><strong className="text-foreground">Law enforcement:</strong> if required by valid legal process, court order, or to protect the safety of our users.</Li>
              <Li><strong className="text-foreground">Business transfers:</strong> in the event of a merger, acquisition, or sale of assets, your data may be transferred to the acquiring entity.</Li>
            </ul>
          </Section>

          <Section id="user-rights" title="9. Your Rights">
            <p>Depending on your jurisdiction, you have the right to:</p>
            <ul className="space-y-1.5 mt-2">
              <Li><strong className="text-foreground">Access:</strong> request a copy of the personal data we hold about you.</Li>
              <Li><strong className="text-foreground">Correction:</strong> update or correct inaccurate information via your account Settings.</Li>
              <Li><strong className="text-foreground">Deletion:</strong> request deletion of your account and associated data (see Section 11).</Li>
              <Li><strong className="text-foreground">Portability:</strong> request your data in a machine-readable format.</Li>
              <Li><strong className="text-foreground">Opt-out of marketing:</strong> unsubscribe from promotional notifications via Settings → Notifications.</Li>
              <Li><strong className="text-foreground">Restrict processing:</strong> in certain circumstances, request that we limit how we use your data.</Li>
            </ul>
            <p className="mt-2">
              To exercise any of these rights, contact us at{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline underline-offset-2">
                {CONTACT_EMAIL}
              </a>. We respond to all requests within 30 days.
            </p>
          </Section>

          <Section id="data-retention" title="10. Data Retention">
            <ul className="space-y-1.5">
              <Li>Active account data is retained for as long as your account is open.</Li>
              <Li>Transaction and payment records are retained for up to 7 years where tax or accounting rules require it.</Li>
              <Li>Messages are retained until you or the other party deletes the conversation, or until your account is deleted.</Li>
              <Li>Logs and analytics data are retained for up to 12 months.</Li>
              <Li>Identity and verification documents are deleted with your account. Documents attached to an approved or active loan are kept until it is closed.</Li>
              <Li>After account deletion, backups may retain your data for up to 90 days before purging.</Li>
            </ul>
          </Section>

          <Section id="account-deletion" title="11. Account Deletion">
            <p>You may delete your account at any time:</p>
            <ul className="space-y-1.5 mt-2">
              <Li>Go to <strong className="text-foreground">Settings → Security → Delete Account</strong> in the app or on the website.</Li>
              <Li>Or use the public deletion page at <Link href="/delete-account" className="text-primary underline underline-offset-2">flexamarket.com/delete-account</Link>.</Li>
              <Li>Or email us at <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline underline-offset-2">{CONTACT_EMAIL}</a> with subject "Account Deletion Request."</Li>
            </ul>
            <p className="mt-2">
              Upon deletion: your profile is anonymized, your active listings are unpublished, and personal
              profile data is removed from the live database. Financial and anti-fraud records required by law
              are retained separately for the legally mandated period. Open orders must be completed or cancelled
              before deletion is finalized.
            </p>
          </Section>

          <Section id="children" title="12. Children's Privacy">
            <p>
              {APP_NAME} accounts are for adults 18 and older. The service is not directed at children.
              We do not knowingly collect personal information from children. If you believe a child has
              provided us with their information, please contact us immediately and we will delete it promptly.
            </p>
          </Section>

          <Section id="changes" title="13. Policy Changes">
            <p>
              We may update this Privacy Policy periodically to reflect changes in our practices or applicable law.
              We will notify you of material changes by posting a notice in the app and/or sending an email
              to the address associated with your account. Continued use of the Service after the effective
              date of any changes constitutes acceptance of the updated policy.
            </p>
          </Section>

          <Section id="contact" title="14. Contact Us">
            <p>For privacy-related questions, requests, or complaints, please contact:</p>
            <div className="mt-3 rounded-xl border border-border bg-card p-4 space-y-2">
              <p className="font-semibold text-foreground">{APP_NAME} — Privacy Team</p>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="inline-flex items-center gap-2 text-primary hover:underline"
              >
                <Mail className="h-4 w-4" />
                {CONTACT_EMAIL}
              </a>
              <p className="text-xs text-muted-foreground pt-1">
                We aim to respond to all privacy inquiries within 30 days.
              </p>
            </div>
          </Section>

          {/* Bottom nav */}
          <div className="pt-6 border-t border-border flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-4">
              <Link href="/terms" className="text-primary hover:underline">Terms of Service</Link>
              <Link href="/" className="text-muted-foreground hover:text-foreground">Home</Link>
            </div>
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} {APP_NAME}. All rights reserved.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
