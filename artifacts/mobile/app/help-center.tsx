/**
 * Help Center — FAQ categories + deep links to support / legal / settings.
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
type Article = { title: string; href: string };
type Category = {
  icon: React.ComponentProps<typeof Feather>["name"];
  title: string;
  tone: keyof typeof TONE_BG;
  articles: Article[];
};

const TONE_BG = {
  emerald: { bg: "#ECFDF5", fg: "#065F46" },
  blue: { bg: "#EFF6FF", fg: "#1D4ED8" },
  amber: { bg: "#FFFBEB", fg: "#B45309" },
  violet: { bg: "#F5F3FF", fg: "#6D28D9" },
  rose: { bg: "#FFF1F2", fg: "#E11D48" },
} as const;

const CATEGORIES: Category[] = [
  {
    icon: "package",
    title: "Orders & delivery",
    tone: "blue",
    articles: [
      { title: "Place an order", href: "/orders" },
      { title: "Track a delivery", href: "/track" },
      { title: "Returns & refunds", href: "/legal/refund-policy" },
      { title: "Open a support ticket", href: "/support" },
    ],
  },
  {
    icon: "credit-card",
    title: "Payments & orders",
    tone: "emerald",
    articles: [
      { title: "How card checkout works", href: "/settings/payments" },
      { title: "My orders", href: "/orders" },
      { title: "Wholesale (chat purchase)", href: "/wholesale" },
      { title: "Subscription plans", href: "/subscription" },
    ],
  },
  {
    icon: "zap",
    title: "Boost & selling",
    tone: "amber",
    articles: [
      { title: "My boosts", href: "/my-boosts" },
      { title: "Create a listing", href: "/sell" },
      { title: "Seller policy", href: "/legal/seller-policy" },
      { title: "Subscription plans", href: "/subscription" },
    ],
  },
  {
    icon: "user",
    title: "Account & security",
    tone: "violet",
    articles: [
      { title: "Security settings", href: "/settings/security" },
      { title: "Forgot password", href: "/auth/forgot-password" },
      { title: "Delete my account", href: "/delete-account" },
      { title: "Privacy policy", href: "/legal/privacy" },
    ],
  },
  {
    icon: "shield",
    title: "Safety",
    tone: "rose",
    articles: [
      { title: "Safety tips", href: "/legal/safety" },
      { title: "Community guidelines", href: "/legal/community-guidelines" },
      { title: "Talk to FlexaBot", href: "/chatbot" },
      { title: "Human support", href: "/support" },
    ],
  },
];

const FAQ = [
  {
    q: "How do I track my order?",
    a: "Open Track from the menu and enter your FM- tracking number, or open the order in My Orders.",
  },
  {
    q: "What is the seller commission?",
    a: "Flexa Market typically takes 7% of the sale price (seller receives 93%), unless a commission promo applies.",
  },
  {
    q: "How do I contact support?",
    a: "Use Support to open a ticket, or ask FlexaBot for quick answers. Agents reply in-app.",
  },
  {
    q: "How do I delete my account?",
    a: "Go to Delete Account, confirm with your password. Data is anonymized; some records are kept for legal reasons.",
  },
];

const QUICK = [
  { label: "Support", icon: "message-circle" as const, href: "/support", filled: true },
  { label: "FlexaBot", icon: "cpu" as const, href: "/chatbot", filled: false },
  { label: "Track", icon: "map-pin" as const, href: "/track", filled: false },
];

export default function HelpCenterScreen() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CATEGORIES;
    return CATEGORIES.map((c) => ({
      ...c,
      articles: c.articles.filter((a) => a.title.toLowerCase().includes(q) || c.title.toLowerCase().includes(q)),
    })).filter((c) => c.articles.length > 0 || c.title.toLowerCase().includes(q));
  }, [query]);

  return (
    <View style={styles.root}>
      <AppHeader title="Help Center" showBack />
      <ScrollView contentContainerStyle={styles.content}>
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>Support</Text>
          <Text style={styles.heroTitle}>How can we help?</Text>
          <Text style={styles.heroSub}>Browse topics or search for an answer.</Text>
          <View style={styles.search}>
            <Feather name="search" size={18} color="#64748B" />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search help…"
              placeholderTextColor="#94A3B8"
            />
            {query.length > 0 ? (
              <Pressable onPress={() => setQuery("")} hitSlop={8}>
                <Feather name="x" size={18} color="#64748B" />
              </Pressable>
            ) : null}
          </View>
        </LinearGradient>

        <View style={styles.quickRow}>
          {QUICK.map((q) => (
            <Pressable
              testID={
                q.href === "/support"
                  ? "auto-help-center-1b6ddcb7"
                  : q.href === "/chatbot"
                    ? "auto-help-center-fd6fb1ca"
                    : "auto-help-center-780a8a6e"
              }
              key={q.href}
              style={[styles.quick, q.filled && styles.quickFilled]}
              onPress={() => router.push(q.href as any)}
            >
              <Feather name={q.icon} size={18} color={q.filled ? "#fff" : FOREST} />
              <Text style={[styles.quickText, q.filled && styles.quickTextFilled]}>{q.label}</Text>
            </Pressable>
          ))}
        </View>

        {filtered.map((cat) => {
          const tone = TONE_BG[cat.tone];
          return (
            <View key={cat.title} style={styles.card}>
              <View style={styles.catHead}>
                <View style={[styles.iconWrap, { backgroundColor: tone.bg }]}>
                  <Feather name={cat.icon} size={18} color={tone.fg} />
                </View>
                <Text style={styles.catTitle}>{cat.title}</Text>
              </View>
              {cat.articles.map((a, idx) => (
                <Pressable
                  testID="auto-help-center-3082d0ec"
                  key={a.title}
                  style={[styles.article, idx === cat.articles.length - 1 && styles.articleLast]}
                  onPress={() => router.push(a.href as any)}
                >
                  <Text style={styles.articleText}>{a.title}</Text>
                  <Feather name="chevron-right" size={16} color="#94A3B8" />
                </Pressable>
              ))}
            </View>
          );
        })}

        <Text style={styles.section}>FAQ</Text>
        {FAQ.map((item, i) => (
          <Pressable
            testID="auto-help-center-1b64a9f8"
            key={item.q}
            style={[styles.faq, openFaq === i && styles.faqOpen]}
            onPress={() => setOpenFaq(openFaq === i ? null : i)}
          >
            <View style={styles.faqRow}>
              <View style={styles.faqIcon}>
                <Feather name="help-circle" size={16} color={FOREST} />
              </View>
              <Text style={styles.faqQ}>{item.q}</Text>
              <Feather
                name={openFaq === i ? "chevron-up" : "chevron-down"}
                size={18}
                color="#64748B"
              />
            </View>
            {openFaq === i ? <Text style={styles.faqA}>{item.a}</Text> : null}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  content: { padding: 16, paddingBottom: 40, gap: 4 },
  hero: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#fff", marginTop: 4 },
  heroSub: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 6, lineHeight: 18 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
    marginTop: 14,
  },
  searchInput: { flex: 1, fontSize: 15, color: "#0F172A" },
  quickRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  quick: {
    flex: 1,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 12,
    alignItems: "center",
    gap: 6,
  },
  quickFilled: {
    backgroundColor: FOREST_DARK,
    borderColor: FOREST_DARK,
  },
  quickText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  quickTextFilled: { color: "#fff" },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 4,
    marginBottom: 12,
    overflow: "hidden",
  },
  catHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  catTitle: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  article: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  articleLast: { borderBottomWidth: 0 },
  articleText: { fontSize: 14, fontWeight: "600", color: "#0F172A", flex: 1, paddingRight: 8 },
  section: {
    marginTop: 8,
    marginBottom: 8,
    marginLeft: 4,
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  faq: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 8,
  },
  faqOpen: { borderColor: "#BBF7D0", backgroundColor: MINT },
  faqRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  faqIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  faqQ: { flex: 1, fontWeight: "700", color: "#0F172A", fontSize: 14 },
  faqA: {
    marginTop: 10,
    marginLeft: 42,
    color: "#475569",
    lineHeight: 20,
    fontSize: 13,
  },
});