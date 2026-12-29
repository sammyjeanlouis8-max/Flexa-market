import {AdminHandoffs} from "@/components/Handoff";
import { CatalogReviewButton } from "@/components/admin/CatalogReview";
import { MediaReviewButton } from "@/components/admin/MediaReview";
import { adminPromoMediaSource } from "@/lib/mediaUrl";
import { ListingDecisions } from "@/components/admin/ListingDecisions";
import { moderationSummary, visibleListingIds } from "@/lib/adminModeration";
import { useMusicEnabled } from "@/lib/musicFeature";
/**
 * Shared Flexa Control module list with real /api/admin/* reads & writes.
 */
import { Feather } from "@expo/vector-icons";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { forceReviewCopy } from "@/lib/forceReviewCopy";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useAdminControl } from "@/context/AdminControlContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { adminSurface } from "@/lib/adminTheme";
import { AdminPushNotificationsPanel } from "@/components/admin/AdminPushNotificationsPanel";
import { apiRequest, formatWhen, money } from "@/lib/request";
import colors from "@/constants/colors";
import { Blank, ControlSheet, Heading, SearchField, Segments, TileIcon, useControlUI } from "./ControlUI";
import { ModuleMetric } from "./ModuleMetric";
import { Avatar, Field, ListingRecord, MoneyRecord, Status } from "./ControlRecords";
import { SupportFilters, SupportTicketCard } from "./SupportInbox";
import { RoleBadge, UserProfileSheet, staffScope } from "./UserProfileSheet";
import { BarList, Person, PreviewRow, PrivateThumb, Thumb, TrendChart, usePhrase } from "./AdminPreview";
import { adminPhrase, countryName, humanize } from "@/lib/adminPhrases";
import { amountText } from "@/lib/controlDesign";
import { MORE_MODULES, adminPathAllowed } from "@/lib/adminModules";
import {
  AdminPromoVideoPlayer,
  AdminPromoVideoThumbRow,
} from "@/components/admin/AdminPromoVideoPlayer";

function ActionChip({
  wide,
  label,
  tone = "neutral",
  onPress,
  disabled,
}: {
  wide?: boolean;
  label: string;
  tone?: "neutral" | "danger" | "ok";
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = useControlUI();
  const text = adminPhrase(c.lang, label);
  const bg=tone==="ok"?"#096841":tone==="danger"?c.card:c.chip;
  const fg=tone==="ok"?"#fff":tone==="danger"?c.danger:c.text;
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: !!disabled }}
      style={[baseStyles.chip,wide&&{flex:1,flexDirection:"row",gap:7,minHeight:50}, { backgroundColor: bg,borderWidth:1,borderColor:tone==="danger"?fg:bg }, disabled && { opacity: 0.45 }]}
      onPress={onPress}
      disabled={disabled}
    >
      {wide&&<Feather name={tone==="ok"?"check":"x"} color={fg} size={18}/>}
      <Text style={[baseStyles.chipText,wide&&{fontSize:16,flexShrink:1}, { color: fg }]}>{text}</Text>
    </Pressable>
  );
}

export type ModuleKind =
  | "users"
  | "listings"
  | "moderation"
  | "payments"
  | "refunds"
  | "boosts"
  | "support"
  | "promo-videos"
  | "operations"
  | "team"
  | "security"
  | "orders"
  | "analytics"
  | "deliveries"
  | "push-notifications"
  | "loans"
  | "flex-card"
  | "transactions"
  | "driver-applications"
  | "agent-applications"
  | "tv"
  | "music"
  | "vip"
  | "rates"
  | "reports"
  | "appeals"
  | "flagged"
  | "live-support"
  | "broadcast-email"
  | "broadcast-sms"
  | "wholesale"
  | "beauty"
  | "services"
  | "restaurants"
  | "autoparts"
  | "system-health"
  | "emergency"
  | "global-search"
  | "mfa"
  | "finance"
  | "delivery-live"
  | "audit-logs"
  | "stripe" | "activity" | "ai"
  | "generic";

export function AdminActionList(props: { slug?:string; kind: ModuleKind; title: string; emptyHint?: string }) {
  const { effectiveCountry } = useAdminControl();
  // Scope changes invalidate page offsets, pending reviews and the previous result set.
  return <ScopedActionList key={JSON.stringify([props.kind, effectiveCountry])} {...props} />;
}

function ScopedActionList({
  kind,
  slug,
  title,
}: {
  kind: ModuleKind;
  slug?:string;
  title: string;
  emptyHint?: string;
}) {
  const ui=useControlUI();
  const moduleKey=slug??kind;
  const def=MORE_MODULES.find(m=>m.slug===moduleKey);
  const [selected,setSelected]=useState<number|null>(null);
  const [filter,setFilter]=useState(kind==="moderation"?"pending":"all");
  const [bulk,setBulk]=useState(false);
  const [rejectNotes,setRejectNotes]=useState<Record<string,string>>({});
  const enabled = useMusicEnabled();
  const { isDark } = useTheme();
  const surface = adminSurface(isDark);
  const styles = useMemo(() => ({
    ...baseStyles,
    ...StyleSheet.create({
      rowTitle:{...baseStyles.rowTitle,color:surface.text},
      row:{...baseStyles.row,borderColor:surface.border,backgroundColor:surface.card,gap:12},
      stat:{...baseStyles.stat,borderColor:surface.border,backgroundColor:surface.card},
      statValue:{...baseStyles.statValue,color:ui.green},
      statLabel:{...baseStyles.statLabel,color:surface.muted},
      meta: { ...baseStyles.meta, color: surface.muted },
      scope: { ...baseStyles.scope, color: surface.muted },
      empty: { ...baseStyles.empty, color: surface.muted },
      note: { ...baseStyles.note, color: surface.muted },
      sectionHeading: { ...baseStyles.sectionHeading, color: surface.text },
      input: { ...baseStyles.input, color: surface.text, backgroundColor: surface.input, borderColor: surface.border },
    }),
  }), [surface.muted, surface.text, surface.border, surface.input]);
  const router = useRouter();
  const { token,user } = useAuth();
  const { t, lang } = useLanguage();
  const ph = usePhrase();
  const ask = (action: string, subject: unknown) => `${ph(action)} · ${subject}?`;
  const forceCopy = forceReviewCopy(lang);
  const params = useLocalSearchParams<{reviewId?: string; userId?: string; listingId?: string; orderId?: string; id?: string; reportId?: string}>();
  const rawReviewId = params.reviewId;
  const rawFocus = params.userId || params.listingId || params.orderId || params.reportId || params.id;
  const [focusId, setFocusId] = useState<number | null>(typeof rawFocus === "string" && /^[1-9][0-9]*$/.test(rawFocus) ? Number(rawFocus) : null);
  const reviewId = typeof rawReviewId === "string" && /^[1-9][0-9]*$/.test(rawReviewId) ? rawReviewId : "";
  const [forceNotes, setForceNotes] = useState<Record<number,string>>({});
  const moderationUi = lang === "fr" ? ["Bloquer le compte", "Suspendre le compte", "Expliquez clairement le motif (10–500 caractères).", "Motif obligatoire", "Durée en jours (1–3650)", "Annuler", "Confirmer le blocage", "Confirmer la suspension"] : lang === "ht" ? ["Bloke kont", "Sispann kont", "Eksplike rezon an klè (10–500 karaktè).", "Rezon obligatwa", "Kantite jou (1–3650)", "Anile", "Konfime blokaj", "Konfime sispansyon"] : lang === "es" ? ["Bloquear cuenta", "Suspender cuenta", "Explique claramente el motivo (10–500 caracteres).", "Motivo obligatorio", "Duración en días (1–3650)", "Cancelar", "Confirmar bloqueo", "Confirmar suspensión"] : ["Block account", "Suspend account", "Enter a clear reason (10–500 characters).", "Reason required", "Duration in days (1–3650)", "Cancel", "Confirm block", "Confirm suspension"];
  const { role, can, isAdmin, isSuperAdmin, effectiveCountry, me, period, setPeriod } = useAdminControl();
  const finance=isSuperAdmin || (role==="admin" && !!user?.isAdmin && can("payments"));
  const [items, setItems] = useState<any[]>([]);
  const [extra, setExtra] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [userModeration, setUserModeration] = useState<{ id: number; name: string; action: "ban" | "restrict" } | null>(null);
  const [userModerationReason, setUserModerationReason] = useState("");
  const [userModerationDays, setUserModerationDays] = useState("7");
  const canModerate = (u: any) => !u.isSuperAdmin && !u.isSystemAccount && u.id !== me?.id && (!u.isAdmin || isSuperAdmin);
  function openUserModeration(u: any, action: "ban" | "restrict") {
    setUserModerationReason("");
    setUserModerationDays("7");
    setUserModeration({ id: u.id, name: u.name || u.email, action });
  }
  const [note, setNote] = useState<string | null>(null);
  const [watchingBoost, setWatchingBoost] = useState<{
    id: number;
    title?: string | null;
    playUrl?: string | null;
    posterUrl?: string | null;
  } | null>(null);
  const [searchQ, setSearchQ] = useState("");
  const [listQuery, setListQuery] = useState("");
  const [moduleSection, setModuleSection] = useState<string | null>(null);
  const [listPage, setListPage] = useState(1);
  const [mfaCode, setMfaCode] = useState("");
  const [emergencyConfirm, setEmergencyConfirm] = useState("");
  const [importQ, setImportQ] = useState("");
  const [importHits, setImportHits] = useState<any[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [importNote, setImportNote] = useState<string | null>(null);
  const [tvImportSource, setTvImportSource] = useState<"archive" | "tvmaze">("archive");
  const [playlistTitle, setPlaylistTitle] = useState("");

  const countryQs = effectiveCountry
    ? `country=${encodeURIComponent(effectiveCountry)}`
    : "";

  const [partialErrors, setPartialErrors] = useState<string[]>([]);
  const revision = useRef(0);
  const [activityId, setActivityId] = useState<number | null>(kind === "activity" ? focusId : null);
  const [page, setPage] = useState(1);
  const serverList = kind === "moderation" || kind === "audit-logs";
  const load = useCallback(
    async (mode: "initial" | "refresh" | "poll" = "initial") => {
      const version = ++revision.current;
      if (!token) return;
      // Never fetch wallet/fintech admin APIs from the store binary.
      if (
        kind === "flex-card" ||
        kind === "transactions" ||
        kind === "loans" ||
        kind === "agent-applications"
      ) {
        setItems([]);
        setExtra(null);
        setLoading(false);
        setRefreshing(false);
        setError(null);
        return;
      }
      if (mode === "refresh") setRefreshing(true);
      else if (mode === "initial") setLoading(true);
      if (mode !== "poll") setNote(null);
      try {
        const failed: string[] = [];
        function missing(section: string) {
          failed.push(section);
          return null;
        }
        let next: any[] = [];
        let extraData: any = null;
        const join = (path: string) => {
          if (!countryQs) return path;
          return path.includes("?") ? `${path}&${countryQs}` : `${path}?${countryQs}`;
        };

        switch (kind) {
          case "ai": {
            const res = await apiRequest<any>("/admin/ai/control", { token });
            extraData = res.providerStatus ? { ...res.providerStatus, usage: res.usage } : null;
            break;
          }
          case "activity": {
            if (activityId != null) {
              const res = await apiRequest<any>(`/admin/users/${activityId}/activity`, { token });
              next = (res.loginLogs ?? []).map((row: any) => ({ ...row, login: true }));
              extraData = { user: res.user, listings: res.listings ?? [], purchases: res.purchases ?? [], sales: res.sales ?? [] };
            } else {
              const res = await apiRequest<any>(join("/admin/users?limit=50"), { token });
              next = Array.isArray(res) ? res : res.users ?? res.items ?? [];
            }
            break;
          }
          case "users": {
            const res = await apiRequest<any>(join("/admin/users?limit=50"), { token });
            next = Array.isArray(res) ? res : res.users ?? res.items ?? [];
            break;
          }
          case "listings": {
            const res = await apiRequest<any>(join("/admin/listings?limit=50"), { token });
            next = Array.isArray(res) ? res : res.listings ?? res.items ?? [];
            break;
          }
          case "moderation": {
            const res = await apiRequest<any>(join(`/admin/moderation?status=${filter}&limit=25&page=${page}`), { token });
            if (!Array.isArray(res.items)) throw new Error("Invalid moderation response");
            next = res.items;
            extraData = { total: res.total };
            break;
          }
          case "stripe": {
            const res = await apiRequest<any>(`/admin/stripe-transactions?page=${page}&limit=50`, { token });
            if (!Array.isArray(res.items)) throw new Error("Invalid Stripe response");
            next = res.items;
            extraData = res.pagination;
            break;
          }
          case "payments":
          case "refunds": {
            const path = `/admin/payments?limit=50&offset=${(page-1)*50}${kind === "refunds" ? "&status=refunded" : filter==="all"?"":"&status="+filter}`;
            const res = await apiRequest<any>(join(path), { token });
            if (!Array.isArray(res)) throw new Error("Invalid payment response");
            next = res;
            break;
          }
          case "boosts": {
            const res = await apiRequest<any>(join("/admin/boosts?limit=50"), { token });
            next = Array.isArray(res) ? res : res.boosts ?? res.items ?? [];
            break;
          }
          case "support": {
            const res = await apiRequest<any>("/support/threads?all=1", { token });
            next = Array.isArray(res) ? res : [];
            break;
          }
          case "promo-videos": {
            // Admin promo video moderation uses /admin/boosts (same as web AdminModerationCenter).
            const res = await apiRequest<any>(join("/admin/boosts?limit=50"), { token });
            const rows = Array.isArray(res) ? res : res.boosts ?? res.items ?? [];
            next = rows.filter((row: any) => row.hasVideo || row.boostVideoUrl || row.playUrl || row.videoUrl || row.listingBoostVideoUrl);
            break;
          }
          case "operations": {
            const res = await apiRequest<any>(join("/admin/stats"), { token });
            extraData = res;
            next = [
              { id: "users", label: "users", value: res?.totalUsers ?? 0, icon: "users", href: "/admin/users" },
              { id: "listings", label: "listings", value: res?.totalListings ?? 0, icon: "package", href: "/admin/listings" },
              { id: "pending", label: "moderation", value: res?.pendingListings ?? 0, icon: "clock", href: "/admin/moderation", pending: true },
              { id: "orders", label: "orders", value: res?.totalOrders ?? 0, icon: "shopping-bag", href: "/admin/orders" },
              { id: "boosted", label: "Boosted", value: res?.boostedListings ?? 0, icon: "zap", href: "/admin/boosts" },
              { id: "featured", label: "Featured", value: res?.featuredListings ?? 0, icon: "star", href: "/admin/listings" },
              { id: "reports", label: "Pending reports", value: res?.pendingReports ?? 0, icon: "flag", href: "/admin/reports", pending: true },
              { id: "flagged", label: "Flagged users", value: res?.flaggedUsers ?? 0, icon: "alert-circle", href: "/admin/flagged", pending: true },
            ];
            break;
          }
          case "team": {
            const res = await apiRequest<any>("/admin/admins", { token }).catch(
              () => apiRequest<any>("/admin/users?limit=100", { token }),
            );
            const all = Array.isArray(res) ? res : res.users ?? res.items ?? res.admins ?? [];
            next = all.filter(
              (u: any) => u.isAdmin || u.isSuperAdmin || ["admin", "superadmin", "moderator", "support"].includes(String(u.role || "").toLowerCase()),
            );
            break;
          }
          case "security": {
            const res = await apiRequest<any>("/admin/logs?limit=50", { token });
            next = Array.isArray(res) ? res : res.logs ?? res.items ?? [];
            break;
          }
          case "orders": {
            const rows = await apiRequest<any>(join(`/admin/orders-overview?limit=50&offset=${(page-1)*50}${focusId != null ? `&search=BZH-${String(focusId).padStart(6, "0")}` : ""}`), {token});
            if (!Array.isArray(rows) || rows.some(row => !row.orderRef)) throw new Error("Invalid order response");
            const seen = new Set<number>();
            next = rows.filter((row) => {
              const id = Number(row.id);
              if (!Number.isFinite(id) || seen.has(id)) return false;
              seen.add(id);
              return true;
            });
            break;
          }
          case "analytics": {
            const res = await apiRequest<any>(
              join(`/admin/analytics/traffic?period=${period}`),
              { token },
            );
            extraData = res;
            if (res?.trafficRestricted) setNote("Traffic statistics are unavailable for this area.");
            next = res?.series ?? [];
            break;
          }
          case "deliveries": {
            const res = await apiRequest<any>(join(`/admin/delivery/list?limit=50${reviewId ? "&reviewId="+reviewId : ""}`), { token }).catch(
              () =>
                apiRequest<any>(join(`/admin/deliveries?limit=50${reviewId ? "&reviewId="+reviewId : ""}`), { token }).catch(() => null),
            );
            if (!res) {
              setNote("Deliveries are unavailable right now.");
              next = [];
            } else {
              next = Array.isArray(res) ? res : res.deliveries ?? res.items ?? [];
            }
            break;
          }
          case "push-notifications": {
            // Stats + compose live in AdminPushNotificationsPanel (same /push/* APIs as web).
            next = [];
            break;
          }
          // loans / flex-card / transactions / agent-applications: store-blocked above (no API).
          case "driver-applications": {
            const res = await apiRequest<any>(join("/admin/delivery/applications"), { token });
            next = Array.isArray(res) ? res : res.applications ?? res.items ?? [];
            break;
          }
          case "tv": {
            const [res, viewers, series] = await Promise.all([
              apiRequest<any>("/admin/tv/programs", { token }).catch(() =>
                apiRequest<any>("/tv/programs", { token }),
              ),
              apiRequest<any>("/admin/tv/broadcast/viewers", { token }).catch(() => null),
              apiRequest<any>("/admin/tv/series", { token }).catch(() => []),
            ]);
            next = Array.isArray(res) ? res : res.programs ?? res.items ?? [];
            extraData = {
              viewers,
              series: Array.isArray(series) ? series : series?.series ?? series?.items ?? [],
            };
            const active = next.filter((p: any) => p.isActive !== false).length;
            setNote(
              `Programs ${next.length} · active ${active} · series ${(extraData.series as any[]).length}` +
                (viewers?.viewerCount != null
                  ? ` · broadcast ${viewers.state || "—"} · viewers ${viewers.viewerCount}`
                  : ""),
            );
            break;
          }
          case "music": {
            if (!enabled) {
              next = [];
              extraData = null;
              setNote("Flexa Music is temporarily disabled.");
              break;
            }

            const [res, stats, storage, musicReports, artists, playlists, providers] = await Promise.all([
              apiRequest<any>("/admin/music?limit=100", { token }),
              apiRequest<any>("/admin/music/stats", { token }).catch(() => null),
              apiRequest<any>("/admin/music/storage-stats", { token }).catch(() => null),
              apiRequest<any>("/admin/reports?targetType=music_track", { token }).catch(() => []),
              apiRequest<any>("/admin/music/artists", { token }).catch(() => []),
              apiRequest<any>("/admin/music/playlists", { token }).catch(() => []),
              apiRequest<any>("/admin/music/providers", { token }).catch(() => null),
            ]);
            next = Array.isArray(res) ? res : res.tracks ?? res.items ?? res.songs ?? [];
            extraData = {
              stats: stats?.summary ?? stats ?? null,
              storage,
              providers,
              reports: Array.isArray(musicReports) ? musicReports : [],
              artists: Array.isArray(artists) ? artists : artists?.artists ?? [],
              playlists: Array.isArray(playlists) ? playlists : playlists?.playlists ?? [],
            };
            {
              const pending = next.filter((t: any) => t.is_active === false || t.isActive === false).length;
              const openReports = (extraData.reports as any[]).filter((r) =>
                ["pending", "open", "reviewing"].includes(String(r.status || "")),
              ).length;
              const pendingStorage = storage?.pending_count ?? storage?.pendingCount;
              setNote(
                `Tracks ${next.length} · pending ${pending} · open music reports ${openReports}` +
                  (extraData.stats?.total_valid_impressions != null
                    ? ` · impressions ${extraData.stats.total_valid_impressions}`
                    : "") +
                  (pendingStorage != null ? ` · storage pending ${pendingStorage}` : ""),
              );
            }
            break;
          }
          case "audit-logs": {
            const res = await apiRequest<any>(`/admin/audit-logs?limit=25&page=${page}`, { token });
            if (!Array.isArray(res.logs)) throw new Error("Invalid audit response");
            extraData = { total: res.total };
            next = res.logs;
            break;
          }
          case "vip": {
            const res = await apiRequest<any>("/admin/subscriptions", { token });
            const rows = Array.isArray(res) ? res : res.subscriptions ?? res.items ?? [];
            next = rows.map((row: any) => row.sub ? {
              ...row.sub,
              userId: row.sub.userId ?? row.user?.id,
              userName: row.user?.name,
              email: row.user?.email,
              avatar: row.user?.avatar,
            } : row);
            break;
          }
          case "rates": {
            const res = await apiRequest<any>("/wallet/admin/settings", { token });
            extraData = res;
            // Store binary: show FX display rates only — no MonCash / cashout / wallet bonus ops.
            next = [
              { id: "htg", label: "HTG → USD", value: res?.rateHtgToUsd ?? "—" },
              { id: "dop", label: "DOP → USD", value: res?.rateDopToUsd ?? "—" },
            ];
            break;
          }
          case "reports": {
            const res = await apiRequest<any>("/admin/reports", { token });
            next = Array.isArray(res) ? res : res.reports ?? res.items ?? [];
            break;
          }
          case "appeals": {
            const res = await apiRequest<any>("/admin/appeals", { token });
            next = Array.isArray(res) ? res : res.appeals ?? res.items ?? [];
            break;
          }
          case "flagged": {
            const res = await apiRequest<any>(join("/admin/users?limit=100"), { token });
            const all = Array.isArray(res) ? res : res.users ?? res.items ?? [];
            next = all.filter(
              (u: any) =>
                u.isFlagged ||
                u.flagged ||
                u.isRestricted ||
                u.isBanned ||
                String(u.status || "").toLowerCase() === "flagged",
            );

            break;
          }
          case "live-support": {
            const res = await apiRequest<any>("/support/threads?all=1", { token });
            next = Array.isArray(res) ? res : res.threads ?? res.items ?? [];
            next = next.filter((thread: any) => !["closed", "resolved"].includes(String(thread.status || "").toLowerCase()));
            break;
          }
          case "broadcast-email": {
            const res = await apiRequest<any>("/admin/broadcast-recipients", { token }).catch(() => null);
            extraData = { canCompose: true, total: res?.total, recipients: res?.users?.length };
            next = [];
            break;
          }
          case "broadcast-sms": {
            const res = await apiRequest<any>("/admin/broadcast-sms-recipients", { token }).catch(
              () => null,
            );
            extraData = {
              canCompose: true,
              total: res?.total,
              twilioConfigured: res?.twilioConfigured,
            };
            next = [];
            break;
          }
          case "wholesale": {
            // Web parity: overview hub + sellers list + pending depot verification queue.
            // Seller API shape uses sellerId/sellerName (not id/name) — map explicitly.
            const [overview, sellersRes, warehousesRes, reportsRes] = await Promise.all([
              apiRequest<any>(join("/wholesale/admin/overview"), { token }).catch(() => missing("overview")),
              apiRequest<any>(join("/wholesale/admin/sellers"), { token }).catch(() => missing("sellers")),
              apiRequest<any>(join("/wholesale/warehouses?admin=1&verified=0&status=pending"), {
                token,
              }).catch(() => missing("warehouses")),
              apiRequest<any>(join("/wholesale/admin/reports"), { token }).catch(() => missing("reports")),
            ]);
            const sellersRaw = Array.isArray(sellersRes)
              ? sellersRes
              : sellersRes?.sellers ?? [];
            const sellers = (sellersRaw as any[]).map((s) => ({
              ...s,
              id: s.id ?? s.sellerId,
              name: s.name || s.sellerName || (s.sellerId != null ? `Seller #${s.sellerId}` : null),
              status: s.status || s.verificationStatus || (Number(s.verified) > 0 ? "verified" : "unverified"),
              country: s.country || s.city || null,
              _kind: "seller" as const,
            }));
            const warehousesRaw = Array.isArray(warehousesRes)
              ? warehousesRes
              : warehousesRes?.warehouses ?? [];
            const pendingDepots = (warehousesRaw as any[]).map((w) => ({
              ...w,
              id: w.id,
              name: w.name || w.title || `Depot #${w.id}`,
              status: w.verificationStatus || w.status || "pending",
              country: w.country || null,
              city: w.city || null,
              sellerName: w.sellerName || (w.sellerId != null ? `Seller #${w.sellerId}` : null),
              _kind: "depot" as const,
            }));
            extraData = {
              overview,
              sellers,
              pendingDepots,
              reports: reportsRes,
            };
            next = [
              {
                id: "products",
                label: "Products",
                value: overview?.products?.total ?? overview?.productCount ?? "—",
              },
              {
                id: "sellers",
                label: "Sellers",
                value: overview?.sellers ?? (sellersRes ? sellers.length : "—"),
              },
              {
                id: "depots",
                label: "Depots",
                value: overview?.warehouses?.total ?? "—",
              },
              {
                id: "pending-depots",
                label: "Pending depots",
                value: overview?.warehouses?.pending ?? (warehousesRes ? pendingDepots.length : "—"),
              },
              ...pendingDepots.slice(0, 30),
              ...sellers.slice(0, 40),
            ];
            break;
          }
          case "beauty": {
            const [bizRes, overview, reports, categories, countries, identity, services, appointments] = await Promise.all([
              apiRequest<any>(join("/beauty/admin/businesses?limit=50"), { token }).catch(() => missing("businesses")),
              apiRequest<any>(join("/beauty/admin/overview"), { token }).catch(() => missing("overview")),
              apiRequest<any>(join("/beauty/admin/reports?limit=20"), { token }).catch(() => missing("reports")),
              isSuperAdmin ? apiRequest<any>(join("/beauty/admin/categories"), { token }).catch(() => missing("categories")) : Promise.resolve(null),
              isSuperAdmin ? apiRequest<any>(join("/beauty/admin/countries"), { token }).catch(() => missing("countries")) : Promise.resolve(null),
              isSuperAdmin ? apiRequest<any>(join("/beauty/admin/identity/pending"), { token }).catch(() => missing("pending")) : Promise.resolve(null),
              apiRequest<any>(join("/beauty/admin/services"), { token }).catch(() => missing("services")),
              isSuperAdmin ? apiRequest<any>(join("/beauty/admin/appointments"), { token }).catch(() => missing("appointments")) : Promise.resolve(null),
            ]);
            const businessesRaw = Array.isArray(bizRes)
              ? bizRes
              : bizRes?.businesses ?? bizRes?.items ?? [];
            const businesses = businessesRaw;
            const reportRows = Array.isArray(reports) ? reports : reports?.reports ?? [];
            const categoryRows = Array.isArray(categories) ? categories : categories?.categories ?? [];
            const countryRows = (Array.isArray(countries) ? countries : countries?.countries ?? []).filter((c:any) => c.enabled === true || c.status === "enabled" || c.status === "approved");
            const identityRows = Array.isArray(identity)
              ? identity
              : identity?.submissions ?? [];
            extraData = { overview, reports: reportRows, categories: categoryRows, countries: countryRows, identity: identityRows, services: services?.services ?? [], appointments: appointments?.appointments ?? [] };
            next = [
              {
                id: "businesses",
                label: "Businesses",
                value: overview?.businesses?.total ?? (bizRes ? businesses.length : "—"),
              },
              {
                id: "pending",
                label: "Pending",
                value: overview?.businesses?.submitted ?? (bizRes ? businesses.filter((b: any) => ["submitted","under_review"].includes(b.status)).length : "—"),
              },
              { id: "services", label: "Services", value: services ? services.services?.length ?? 0 : "—" },
              { id: "appointments", label: "Appointments", value: appointments ? appointments.appointments?.length ?? 0 : "—" },
              { id: "identity", label: "ID checks", value: identity ? identityRows.length : "—" },
              { id: "reports", label: "Reports", value: reports ? reportRows.length : "—" },
              { id: "categories", label: "Categories", value: categories ? categoryRows.length : "—" },
              {
                id: "countries",
                label: "Countries",
                value: countries ? countryRows.length : "—",
              },
              ...businesses,
            ];
            break;
          }
          case "services": {
            const [bizRes, overview, live, reports, categories, countries, offerings, bookings] = await Promise.all([
              apiRequest<any>(join("/services/admin/businesses?limit=50"), { token }).catch(() => missing("businesses")),
              apiRequest<any>(join("/services/admin/overview"), { token }).catch(() => missing("overview")),
              apiRequest<any>(join("/services/admin/live-monitoring"), { token }).catch(() => missing("live-monitoring")),
              apiRequest<any>(join("/services/admin/reports?limit=20"), { token }).catch(() => missing("reports")),
              apiRequest<any>(join("/services/admin/categories"), { token }).catch(() => missing("categories")),
              apiRequest<any>(join("/services/admin/countries"), { token }).catch(() => missing("countries")),
              isSuperAdmin ? apiRequest<any>(join("/services/admin/offerings"), { token }).catch(() => missing("offerings")) : Promise.resolve(null),
              isSuperAdmin ? apiRequest<any>(join("/services/admin/bookings"), { token }).catch(() => missing("bookings")) : Promise.resolve(null),
            ]);
            const businesses = Array.isArray(bizRes)
              ? bizRes
              : bizRes?.businesses ?? bizRes?.items ?? [];
            const reportRows = Array.isArray(reports) ? reports : reports?.reports ?? [];
            const categoryRows = Array.isArray(categories) ? categories : categories?.categories ?? [];
            const countryRows = (Array.isArray(countries) ? countries : countries?.countries ?? []).filter((c:any) => c.enabled === true || c.status === "enabled" || c.status === "approved");
            extraData = { overview, live, reports: reportRows, categories: categoryRows, countries: countryRows, local: offerings?.offerings?.filter((r:any)=>r.serviceLocation!=="remote") ?? [], digital: offerings?.offerings?.filter((r:any)=>r.serviceLocation==="remote") ?? [], bookings: bookings?.bookings ?? [] };
            next = [
              {
                id: "providers",
                label: "Providers",
                value: overview?.businesses?.total ?? (bizRes ? businesses.length : "—"),
              },
              {
                id: "pending",
                label: "Pending",
                value: overview?.businesses?.submitted ?? (bizRes ? businesses.filter((b: any) => ["pending","submitted","under_review"].includes(b.status)).length : "—"),
              },
              {
                id: "live",
                label: "Live jobs",
                value: live ? (live.bookings ?? []).length : "—",
              },
              {
                id: "alerts",
                label: "Safety alerts",
                value: live ? (live.alerts ?? []).length : "—",
              },
              { id: "reports", label: "Reports", value: reports ? reportRows.length : "—" },
              { id: "categories", label: "Categories", value: categories ? categoryRows.length : "—" },
              {
                id: "countries",
                label: "Countries",
                value: countries ? countryRows.length : "—",
              },
              ...(isSuperAdmin ? [
                { id: "local", label: "Local services", value: offerings ? extraData.local.length : "—" },
                { id: "digital", label: "Digital services", value: offerings ? extraData.digital.length : "—" },
                { id: "bookings", label: "Bookings", value: bookings ? extraData.bookings.length : "—" },
              ] : []),
              ...businesses,
            ];
            break;
          }
          case "restaurants": {
            const [res, pending] = await Promise.all([
              apiRequest<any>(join("/admin/restaurants"), { token }).catch(() => missing("restaurants")),
              apiRequest<any>(join("/admin/restaurants/identity/pending"), { token }).catch(() => missing("identity")),
            ]);
            const restaurants = Array.isArray(res)
              ? res
              : res?.restaurants ?? res?.items ?? [];
            const submissions = pending?.submissions ?? pending?.pending ?? [];
            next = [
              {
                id: "open-native-mgmt",
                label: "OPEN NATIVE MANAGEMENT",
                value: "Tap Approve on any row or open /admin/restaurants",
                href: "/admin/restaurants",
              },
              {
                id: "idv-pending",
                label: "ID checks",
                value: Array.isArray(submissions) ? submissions.length : "—",
              },
              ...restaurants.slice(0, 40),
            ];
            break;
          }
          case "autoparts": {
            const [res, metrics, catalog, reports, audit] = await Promise.all([
              apiRequest<any>(join("/autoparts/admin/stores?limit=50"), { token }).catch(() => missing("stores")),
              apiRequest<any>(join("/autoparts/admin/metrics"), { token }).catch(() => missing("metrics")),
              apiRequest<any>(join("/autoparts/admin/catalog"), { token }).catch(() => missing("catalog")),
              isSuperAdmin && !effectiveCountry ? apiRequest<any>("/autoparts/admin/reports", { token }).catch(() => missing("reports")) : Promise.resolve(null),
              isSuperAdmin && !effectiveCountry ? apiRequest<any>("/autoparts/admin/audit", { token }).catch(() => missing("audit")) : Promise.resolve(null),
            ]);
            const stores = Array.isArray(res) ? res : res?.stores ?? res?.items ?? [];
            const catalogRows = catalog?.products ?? [];
            extraData = { catalog: catalogRows, reports: reports?.reports ?? [], audit: audit?.logs ?? [] };
            next = [
              { id: "stores", label: "Stores", value: metrics?.stores?.total ?? (res ? stores.length : "—") },
              { id: "pending", label: "Pending", value: metrics?.stores?.submitted ?? (res ? stores.filter((r:any)=>["submitted","under_review"].includes(r.status)).length : "—") },
              { id: "catalog", label: "Catalog", value: metrics?.catalog?.total ?? (catalog ? catalogRows.length : "—") },
              ...(isSuperAdmin && !effectiveCountry ? [
                { id: "reports", label: "Reports", value: reports?.reports?.length ?? "—" },
                { id: "audit", label: "Audit logs", value: audit?.logs?.length ?? "—" },
              ] : []),
              ...stores,
            ];
            break;
          }
          case "system-health": {
            const res = await apiRequest<any>("/admin/system-health", { token });
            extraData = res;
            next = Array.isArray(res?.checks) ? res.checks : [];
            break;
          }
          case "emergency": {
            if (!isSuperAdmin) {
              setNote("Super Admin only.");
              next = [];
              break;
            }
            const res = await apiRequest<any>("/admin/emergency", { token });
            extraData = res?.flags ?? res;
            next = [
              { id: "emergency_freeze_boosts", label: "Freeze boosts", on: !!res?.flags?.freezeBoosts },
              { id: "emergency_freeze_payouts", label: "Freeze payouts", on: !!res?.flags?.freezePayouts },
              { id: "emergency_freeze_new_listings", label: "Freeze new listings", on: !!res?.flags?.freezeNewListings },
              { id: "emergency_freeze_logins", label: "Freeze logins", on: !!res?.flags?.freezeLogins },
            ];
            break;
          }
          case "global-search": {
            next = [];

            break;
          }
          case "mfa": {
            const res = await apiRequest<any>("/admin/mfa/status", { token });
            extraData = res;
            next = [{
              id: "status",
              label: res?.enabled ? "MFA enabled" : res?.enrolled ? "MFA enrolled, not enabled" : "MFA not enrolled",
            }];
            break;
          }
          case "finance": {
            const res = await apiRequest<any>("/admin/finance/reconciliation?days=30", { token });
            extraData = res;
            next = Array.isArray(res?.buckets) ? res.buckets : [];
            break;
          }
          case "delivery-live": {
            const res = await apiRequest<any>(join("/admin/delivery/live?limit=50"), { token });
            extraData = res?.counts ?? null;
            next = Array.isArray(res?.deliveries) ? res.deliveries : [];
            break;
          }
          default:
            next = [];
            
        }
        if (version !== revision.current) return;
        setPartialErrors(failed);
        if (failed.length) setNote(null);
        setItems(next);
        setExtra(extraData);
        setError(null);
      } catch (e) {
        if (version !== revision.current) return;
        setExtra(null);
        setPartialErrors([]);
        setError(e instanceof Error ? e.message : "Failed to load");
        setItems([]);
      } finally {
        if (version !== revision.current) return;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, kind, filter, countryQs, effectiveCountry, isSuperAdmin, period, page, activityId, enabled, reviewId, focusId],
  );

  useEffect(() => {
    void load();
    const timer = kind === "deliveries" || kind === "delivery-live" || kind === "live-support" || slug === "actions" ? setInterval(() => void load("poll"), 15000) : undefined;
    return () => { if(timer) clearInterval(timer); revision.current++; };
  }, [load, kind, slug]);

  const supportList = kind === "support" || kind === "live-support";
  const [supportFilter, setSupportFilter] = useState("all");
  const focusedBefore = useRef(false);
  useFocusEffect(useCallback(() => {
    if (supportList && focusedBefore.current) void load("poll");
    focusedBefore.current = true;
  }, [supportList, load]));

  useEffect(() => {
    setImportHits([]);
    setImportNote(null);
    setImportQ("");
    setPlaylistTitle("");
  }, [kind]);

  useEffect(() => {
    setListQuery("");
    setListPage(1);
  }, [kind, effectiveCountry]);

  const listKinds = useMemo(() => new Set([
    "users", "listings", "moderation", "boosts", "support", "promo-videos", "deliveries",
    "driver-applications", "reports", "appeals", "flagged", "live-support", "security",
    "audit-logs", "activity", "team", "vip", "delivery-live","orders","payments","stripe","refunds",
  ]), []);
  const filteredItems = useMemo(() => {
    if (!listKinds.has(kind)) return items;
    if (focusId != null && kind !== "activity" && items.some((row) => Number(row.id) === focusId)) return items.filter((row) => Number(row.id) === focusId);
    const q = listQuery.trim().toLowerCase();
    const matches=supportList&&supportFilter!=="all"?items.filter(row=>row.status===supportFilter):kind==="listings"&&filter!=="all"?items.filter(row=>row.moderationStatus===filter):
      (kind==="boosts"||kind==="promo-videos")&&filter!=="all"?items.filter(row=>String(row.status||row.reviewStatus)==filter):items;
    if(!q)return matches;
    return matches.filter((row) => JSON.stringify(row).toLowerCase().includes(q));
  }, [items, kind, filter, listKinds, listQuery, focusId, supportList, supportFilter]);
  const amounts=["orders","payments","stripe","refunds"].includes(kind);
  const pageSize = amounts?50:25;
  const visibleItems = useMemo(() => {
    if (!listKinds.has(kind)) return items;
    const start = (listPage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, items, kind, listKinds, listPage]);
  const listPageCount = Math.max(1, Math.ceil(filteredItems.length / pageSize));

  useEffect(()=>{if(listPage>listPageCount)setListPage(listPageCount)},[listPage,listPageCount]);
  function changeFilter(next:string){
    if(filter===next || busyId)return;
    setSelected(null);setBulk(false);setItems([]);setExtra(null);setPage(1);setListPage(1);setFilter(next);
  }
  const visibleIds = kind === "moderation" ? visibleListingIds(visibleItems) : [];
  const pages = Math.max(1, Math.ceil((extra?.total ?? 0) / pageSize));
  useEffect(() => {
    if (serverList && extra?.total != null && page > pages) setPage(pages);
  }, [serverList, extra, page, pages]);

  const [review, setReview] = useState<{id:number; refund:boolean} | null>(null);
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  function reviewPayment(id:number, refund:boolean) {
    setReference("");
    setReason("");
    setCode("");
    setReview({id,refund});
  }
  const actionPending = useRef(false);
  const runAction = useCallback(
    async (
      key: string,
      path: string,
      opts: { method?: string; body?: unknown; confirm?: string } = {},
    ) => {
      if (!token) return;
      const go = async () => {
        if (actionPending.current) return;
        actionPending.current = true;
        setBusyId(key);
        try {
          const result = await apiRequest(path, {
            token,
            method: opts.method || "POST",
            body: opts.body,
          });
          setSelected(null);
          if (key.startsWith("user-moderation-")) setUserModeration(null);
          if (key.startsWith("payment-")) {
            setReview(null);
            setCode("");
          }
          await load("refresh");
          if (key === "bulk-mod") {
            const summary = moderationSummary(result, (opts.body as { ids: number[] }).ids.length);
            Alert.alert(summary.title, summary.message);
          } else {
            Alert.alert(adminPhrase(lang, "Saved"), adminPhrase(lang, "Action completed."));
          }
        } catch (e) {
          Alert.alert(adminPhrase(lang, "Action failed"), e instanceof Error ? e.message : adminPhrase(lang, "Try again"));
        } finally {
          actionPending.current = false;
          setBusyId(null);
        }
      };
      if (opts.confirm) {
        Alert.alert(adminPhrase(lang, "Confirm"), opts.confirm, [
          { text: adminPhrase(lang, "Cancel"), style: "cancel" },
          { text: adminPhrase(lang, "Continue"), style: "destructive", onPress: () => void go() },
        ]);
      } else {
        await go();
      }
    },
    [token, load, lang],
  );

  function runSearch() {
    const q = searchQ.trim();
    if (!token || q.length < 2 || busyId === "search") return;
    void (async () => {
      setBusyId("search");
      try {
        const res = await apiRequest<any>(`/admin/global-search?q=${encodeURIComponent(q)}`, { token });
        const results = Array.isArray(res?.results) ? res.results : [];
        setItems(results.flatMap((hit:{href?:string;bucket:string;id:number})=>{
          const href=hit.bucket==="orders"?"/admin/orders?orderId="+hit.id:String(hit.href??"");
          const target=href.split("?")[0];
          return adminPathAllowed(target,role,can) && (target!=="/admin/music" || enabled) ? [{...hit,href}]:[];
        }));
        setExtra({ searched: true });
        setNote(null);
      } catch (e) {
        Alert.alert(ph("Action failed"), e instanceof Error ? e.message : ph("Try again"));
      } finally {
        setBusyId(null);
      }
    })();
  }

  function deliverySummary(d: any) {
    return <>
      <PreviewRow media={<Thumb uri={d.listingImage} icon="truck" />} title={d.listingTitle || `${ph("Delivery")} #${d.id}`}
        meta={[`#${d.id}`, [d.deliveryCity || d.city, d.country].filter(Boolean).join(", "), d.createdAt ? formatWhen(d.createdAt) : null].filter(Boolean).join(" · ")} />
      <View style={styles.record}>
        <View style={{ flex: 1 }}><Status value={d.status || "—"} /></View>
        {d.totalAmount != null && <Text style={styles.rowTitle}>{amountText(d.totalAmount, d.currency || "USD")}</Text>}
      </View>
      <View style={[styles.people, { backgroundColor: surface.chip }]}>
        {d.driverName ? <Person name={d.driverName} avatar={d.driverAvatar} role={ph("Driver")} /> : <Text style={styles.meta}>{ph("No driver")}</Text>}
        <Person name={d.buyerName} avatar={d.buyerAvatar} role={ph("Buyer")} />
        <Person name={d.sellerName} avatar={d.sellerAvatar} role={ph("Seller")} />
      </View>
    </>;
  }

  function deliveryReviewActions(d: any) {
    const eligible = ["picked_up","on_the_way","arrived","buyer_absent"].includes(d.status);
    const review = d.forceReview;
    return <>
      {(d.pickupPhotoUrl || d.dropoffPhotoUrl) && <View style={{ flexDirection:"row", gap:8, flexWrap:"wrap" }}>
        {[d.pickupPhotoUrl,d.dropoffPhotoUrl].map((uri: string | null, i: number) => uri ?
          <View key={i} style={{ gap: 4 }}>
            <Thumb uri={uri} size={120} icon="image" zoom />
            <Text style={styles.meta}>{ph(i === 0 ? "Pickup proof" : "Delivery proof")}</Text>
          </View> : null)}
      </View>}
      {review && <View style={{gap:4,paddingVertical:8}}>
        <Text style={styles.rowTitle}>{review.status === "requested" ? forceCopy[2] : review.status === "processing" ? forceCopy[3] : review.status === "closed" ? forceCopy[8] : forceCopy[4]}</Text>
        {review.requestedBy ? <Text style={styles.meta}>{forceCopy[5]}: {review.requestedBy} · {formatWhen(review.requestedAt)}</Text> : null}
        {review.reason ? <Text style={[styles.meta,{color:surface.text}]}>{review.reason}</Text> : null}
        {review.claimedBy ? <Text style={styles.meta}>{forceCopy[6]}: {review.claimedBy} · {formatWhen(review.claimedAt)}</Text> : null}
      </View>}
      {isAdmin && eligible && !review && <View style={{gap:8}}>
        <TextInput style={styles.input} value={forceNotes[d.id] || ""} onChangeText={value => setForceNotes(notes => ({...notes,[d.id]:value}))}
          placeholder={forceCopy[1]} placeholderTextColor={surface.muted} maxLength={600} multiline accessibilityLabel={forceCopy[1]}/>
        <ActionChip label={forceCopy[0]} tone="ok" disabled={(forceNotes[d.id] || "").trim().length < 5 || busyId === `del-${d.id}`}
          onPress={() => void runAction(`del-${d.id}`, `/admin/deliveries/${d.id}/force-review`, {body:{reason:(forceNotes[d.id] || "").trim()}})} />
      </View>}
      {isSuperAdmin && <View style={styles.actions}>
        {eligible && review?.status === "requested" && <ActionChip label={forceCopy[7]} tone="ok" disabled={busyId === `del-${d.id}`}
          onPress={() => void runAction(`del-${d.id}`, `/admin/deliveries/${d.id}/force-complete`, {method:"POST",body:{},confirm:`${forceCopy[7]} #${d.id}?`})}/>}
        {["waiting","driver_assigned"].includes(d.status) && <ActionChip label={lang==="ht"?"Anile":lang==="fr"?"Annuler":lang==="es"?"Cancelar":"Cancel"} tone="danger" disabled={busyId === `del-${d.id}`}
          onPress={() => void runAction(`del-${d.id}`, `/admin/deliveries/${d.id}/cancel`, {method:"POST",body:{reason:"Cancelled from native Flexa Control"},confirm:ask("Cancel", `${ph("Delivery")} #${d.id}`)})}/>}
      </View>}
    </>;
  }

  const searchMusicImport = useCallback(
    async (provider: "jamendo" | "pixabay") => {
      if (!token || !importQ.trim()) {
        Alert.alert("Search", "Enter a query first");
        return;
      }
      setImportBusy(true);
      setImportNote(null);
      try {
        const path =
          provider === "jamendo"
            ? `/admin/music/jamendo/search?q=${encodeURIComponent(importQ.trim())}&limit=20`
            : `/admin/music/pixabay/search?q=${encodeURIComponent(importQ.trim())}&limit=20`;
        const res = await apiRequest<any>(path, { token });
        const hits = Array.isArray(res?.results) ? res.results : [];
        setImportHits(hits.map((h: any) => ({ ...h, _provider: provider })));
        setImportNote(res?.note || `${hits.length} results from ${provider}`);
      } catch (e) {
        setImportHits([]);
        Alert.alert("Import search failed", e instanceof Error ? e.message : "Try again");
      } finally {
        setImportBusy(false);
      }
    },
    [token, importQ],
  );

  const searchTvImport = useCallback(async () => {
    if (!token || !importQ.trim()) {
      Alert.alert("Search", "Enter a query first");
      return;
    }
    setImportBusy(true);
    setImportNote(null);
    try {
      const path =
        tvImportSource === "archive"
          ? `/admin/tv/import/archive?q=${encodeURIComponent(importQ.trim())}&rows=20`
          : `/admin/tv/import/tvmaze?q=${encodeURIComponent(importQ.trim())}`;
      const res = await apiRequest<any>(path, { token });
      const hits = Array.isArray(res?.results) ? res.results : [];
      setImportHits(hits.map((h: any) => ({ ...h, _source: tvImportSource })));
      setImportNote(`${hits.length} results · ${tvImportSource}`);
    } catch (e) {
      setImportHits([]);
      Alert.alert("TV import search failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setImportBusy(false);
    }
  }, [token, importQ, tvImportSource]);

  /** Defense-in-depth: wallet/fintech admin kinds never render ops UI in store binaries. */
  const STORE_BLOCKED_KINDS = new Set<ModuleKind>([
    "flex-card",
    "transactions",
    "loans",
    "agent-applications",
  ]);
  if (STORE_BLOCKED_KINDS.has(kind)) {
    return (
      <View style={styles.root} testID="admin-action-store-blocked">
        <View style={styles.head}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.scope}>
            Wallet, card, cash-agent, and loan operations are restricted from this mobile console.
          </Text>
          <Pressable
            testID="admin-action-store-blocked-back"
            style={styles.chip}
            onPress={() => router.replace("/admin" as any)}
          >
            <Text style={styles.chipText}>Back to Command Center</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const titleBar=<View style={styles.head}>
    <Heading title={ui.tr(moduleKey,title)} icon={["listings","moderation","payments","orders","analytics"].includes(kind)?undefined:def?.icon}/>
    {["ai","stripe","audit-logs"].includes(kind) ? <Text style={styles.scope}>{ui.tr("global")}</Text> :
      !effectiveCountry && me?.scopeLevel && <Text style={styles.scope}>{me.scopeLevel}</Text>}
  </View>;
  if (kind === "push-notifications") {
    return <View style={styles.root} testID="admin-push-notifications-module">{titleBar}<AdminPushNotificationsPanel/></View>;
  }
  return (
    <View style={[styles.root, { backgroundColor: surface.bg }]}>
      {titleBar}
      {isAdmin && (kind === "wholesale" || kind === "beauty" || kind === "services" || kind === "autoparts" || kind === "restaurants") && (
        <View style={{ width: "100%", maxWidth: 820, alignSelf: "center", paddingHorizontal: 16, paddingBottom: 8 }}><CatalogReviewButton module={kind === "restaurants" ? "restaurant" : kind} country={effectiveCountry} /></View>
      )}
      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={colors.flexaGreen}
            />
          }
        >
          {error ? (
            <View style={styles.banner}>
              <Text style={styles.bannerText}>{error}</Text>
              <Pressable onPress={() => void load()}>
                <Text style={styles.retry}>{ph("Retry")}</Text>
              </Pressable>
            </View>
          ) : null}
          {partialErrors.length > 0 && <View style={styles.banner}>
            <Text style={styles.bannerText}>{ph("Some sections could not load")} · {partialErrors.map(humanize).join(", ")}</Text>
            <ActionChip label="Retry" onPress={() => void load()} />
          </View>}
          {note ? <Text style={styles.note}>{ph(note)}</Text> : null}
          {kind === "moderation" && <MediaReviewButton />}
          {kind === "promo-videos" && <MediaReviewButton scope="boost_video" />}
          {listKinds.has(kind) && !(kind === "activity" && activityId != null) ? (
            <View style={{ gap: 8, marginBottom: 10 }}>
              <SearchField value={listQuery} onChange={value=>{setListQuery(value);setListPage(1);}}
                placeholder={ui.tr(kind==="listings"?"findListing":serverList||amounts?"findPage":"find")}/>
              {focusId != null && kind !== "activity" && items.some((row) => Number(row.id) === focusId) && <View style={styles.actions}>
                <ActionChip label={`#${focusId} · ${ui.tr("clear")}`} onPress={() => setFocusId(null)} />
              </View>}
              {["boosts","promo-videos"].includes(kind) && items.length > 0 && <View style={styles.grid}>
                {["all",...Array.from(new Set(items.map(row=>String(kind==="listings"?row.moderationStatus:row.status||row.reviewStatus||"")).filter(Boolean))).slice(0,5)].map(status=><ModuleMetric key={status}
                  label={ui.tr(status, humanize(status))} active={filter===status}
                  icon={status==="all"?"layers":status==="active"?"zap":status==="expired"?"clock":"circle"}
                  value={status==="all"?items.length:items.filter(row=>String(kind==="listings"?row.moderationStatus:row.status||row.reviewStatus||"")===status).length}
                  onPress={()=>{setFilter(status);setListPage(1);setSelected(null);}}/> )}
              </View>}
              {kind==="listings"&&<Segments choices={["all","pending","approved","rejected"]} value={filter} change={changeFilter}/>}
              {kind==="moderation"&&<Segments choices={["pending","approved","rejected"]} value={filter} change={changeFilter}/>}
              {supportList && <SupportFilters rows={items} value={supportFilter} live={kind === "live-support"} change={(next) => { setSupportFilter(next); setListPage(1); }} />}
              {kind==="payments"&&<Segments choices={["all","pending","completed","refunded"]} value={filter} change={changeFilter}/>}
              <Text style={styles.meta}>
                {filteredItems.length} · {ui.tr(moduleKey,title)}
                {serverList && extra ? ` / ${extra.total}` : null}
                {filteredItems.length > pageSize ? ` · ${ui.tr("page")} ${listPage}/${listPageCount}` : ""}
              </Text>
            </View>
          ) : null}

          {kind === "analytics" && <View style={{marginBottom:14}}>
            <Segments filled choices={["today","7d","30d","year"] as const} value={period} change={setPeriod}/>
          </View>}
          {kind === "analytics" && extra?.summary ? (() => {
            const sum = extra.summary;
            const tiles: [string, unknown, any][] = [
              ["Visitors", sum.rangeUniqueVisitors, "users"], ["Sessions", sum.rangeSessions, "activity"],
              ["Page views", sum.rangePageViews, "eye"], ["Product views", sum.rangeProductViews, "package"],
              ["Online now", sum.activeNow ?? sum.onlineUsers, "radio"], ["Registered", sum.registeredVisitors, "user-check"],
              ["Guests", sum.guestVisitors, "user"], ["Visits today", sum.visitsToday, "sun"],
              ["Visits this week", sum.visitsThisWeek, "calendar"], ["Visits this month", sum.visitsThisMonth, "bar-chart-2"],
              ["All-time visits", sum.visitsAllTime, "globe"],
            ];
            const bars = (rows: any, key: string) => (Array.isArray(rows) ? rows : []).map((r: any) => ({ label: humanize(r[key] || "—"), value: Number(r.visitors ?? r.visits ?? r.count ?? 0) }));
            return <>
              <View style={styles.grid}>{tiles.filter(([, v]) => v != null).map(([label, value, icon]) => <ModuleMetric key={label} label={ph(label)} value={value} icon={icon} />)}</View>
              <TrendChart title={ph("Traffic over time")} points={items.map((p) => ({ label: String(p.date ?? ""), value: Number(p.visits ?? 0) }))} />
              <BarList title={ph("Countries")} rows={bars(extra.countries, "country")} />
              <BarList title={ph("Devices")} rows={bars(extra.devices, "device")} />
              <BarList title={ph("Sources")} rows={bars(extra.sources, "source")} />
            </>;
          })() : null}

          {kind === "operations" ? <>
            <View style={styles.grid}>
              {visibleItems.map((it) => (
                <ModuleMetric key={it.id} label={ui.tr(it.label, ph(it.label))} value={it.value} icon={it.icon} pending={it.pending && Number(it.value) > 0}
                  onPress={adminPathAllowed(it.href, role, can) ? () => router.push(it.href as any) : undefined} />
              ))}
            </View>
            {["appeals", "support", "delivery-live"].filter((slug) => adminPathAllowed(`/admin/${slug}`, role, can)).map((slug) => (
              <Pressable key={slug} accessibilityRole="button" style={styles.row} onPress={() => router.push(`/admin/${slug}` as any)}>
                <TileIcon name={MORE_MODULES.find((m) => m.slug === slug)?.icon ?? "grid"} />
                <Text style={[styles.rowTitle, { flex: 1 }]}>{ui.tr(slug, humanize(slug))}</Text>
                <Feather name="chevron-right" size={18} color={ui.muted} />
              </Pressable>
            ))}
          </> : null}

          {kind === "wholesale"
            ? (() => {
                const stats = items.filter(
                  (it) => it.label != null && it.value != null && !it._kind,
                );
                const depots = items.filter((it) => it._kind === "depot");
                const sellers = items.filter((it) => it._kind === "seller");
                return (
                  <>
                    <View style={styles.grid}>
                      {stats.map((it) => (
                        <ModuleMetric key={it.id} label={ph(it.label)} value={it.value} testID={`admin-wholesale-stat-${it.id}`}
                          icon={it.id==="products"?"package":it.id==="sellers"?"users":it.id==="depots"?"box":"clock"} pending={it.id==="pending-depots"}
                          onPress={isAdmin ? () => {
                            const path = it.id==="products" ? "products" : it.id==="sellers" ? "sellers" : "warehouses";
                            const params = new URLSearchParams(effectiveCountry ? {country: effectiveCountry} : {});
                            if (it.id==="pending-depots") params.set("status","pending");
                            else if (it.id==="depots") params.set("status","all");
                            router.push(`/wholesale/admin/${path}?${params}` as any);
                          } : undefined}/>
                      ))}
                    </View>

                    {isAdmin && ["products","sellers","warehouses",...(isSuperAdmin && !effectiveCountry ? ["categories","countries"] : []),"reports","flags","chats"].map(path=><Pressable key={path} accessibilityRole="button" style={styles.row} onPress={()=>router.push(`/wholesale/admin/${path}${effectiveCountry ? "?country="+encodeURIComponent(effectiveCountry) : ""}` as any)}>
                      <TileIcon name={({products:"package",sellers:"users",warehouses:"box",categories:"grid",countries:"globe",reports:"flag",flags:"alert-triangle",chats:"message-circle"} as Record<string,any>)[path]}/><Text style={[styles.rowTitle,{flex:1}]}>{t(({products:"wholesale_titleAdminProducts",sellers:"wholesale_titleAdminSellers",warehouses:"wholesale_titleAdminDepots",categories:"wholesale_titleAdminCategories",countries:"wholesale_titleAdminCountries",reports:"wholesale_titleAdminReports",flags:"wholesale_titleAdminFlags",chats:"wholesale_titleAdminChats"} as Record<string,string>)[path]) || path}</Text><Feather name="chevron-right" size={18} color={ui.muted}/>
                    </Pressable>)}
                    <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                      <Text style={[styles.rowTitle, { color: surface.text }]}>{t("wholesale_subtitleAdminReports")}</Text>
                      <Text style={styles.meta}>
                        {t("wholesale_openReports")} · {extra?.reports?.overview?.openReports ?? "—"}{"  "}
                        {t("wholesale_openDisputes")} · {extra?.reports?.overview?.openDisputes ?? "—"}
                      </Text>
                      <ActionChip label={t("wholesale_titleAdminReports")} onPress={() => router.push("/wholesale/admin/reports")} />
                    </View>
                    <Text style={styles.sectionHeading}>{ph("Pending depots")}</Text>
                    {depots.length === 0 ? (
                      <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]} testID="admin-wholesale-depots-empty">
                        <Text style={styles.meta}>{ph("No pending depots")}</Text>
                      </View>
                    ) : (
                      depots.map((w) => (
                        <View key={`depot-${w.id}`} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]} testID={`admin-wholesale-depot-${w.id}`}>
                          <PreviewRow media={<Thumb uri={w.logoUrl || w.coverImageUrl || w.photos?.[0]} icon="box" zoom />} title={w.name}
                            meta={[w.city, w.country].filter(Boolean).join(", ") || "—"} status={w.status} />
                          <Person name={w.sellerName} avatar={w.sellerAvatar} role={ph("Seller")} />
                          {w.address ? <Text style={styles.meta}>{w.address}</Text> : null}
                          <View style={styles.actions}>
                            <ActionChip
                              label="Verify"
                              tone="ok"
                              disabled={!isAdmin || busyId === `wh-verify-${w.id}`}
                              onPress={() =>
                                void runAction(`wh-verify-${w.id}`, `/wholesale/warehouses/${w.id}`, {
                                  method: "PATCH",
                                  body: { verificationStatus: "verified" },
                                  confirm: ask("Verify", w.name),
                                })
                              }
                            />
                            <ActionChip
                              label="Reject"
                              tone="danger"
                              disabled={!isAdmin || busyId === `wh-reject-${w.id}`}
                              onPress={() =>
                                void runAction(`wh-reject-${w.id}`, `/wholesale/warehouses/${w.id}`, {
                                  method: "PATCH",
                                  body: {
                                    verificationStatus: "rejected",
                                    rejectionReason: "Failed verification review",
                                  },
                                  confirm: ask("Reject", w.name),
                                })
                              }
                            />
                          </View>
                        </View>
                      ))
                    )}

                    <Text style={styles.sectionHeading}>{ph("Sellers")}</Text>
                    {sellers.length === 0 ? (
                      <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]} testID="admin-wholesale-sellers-empty">
                        <Text style={styles.meta}>{ph("No sellers yet")}</Text>
                      </View>
                    ) : (
                      sellers.map((s) => (
                        <View
                          key={`seller-${s.id ?? s.sellerId}`}
                          style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}
                          testID={`admin-wholesale-seller-${s.id ?? s.sellerId}`}
                        >
                          <PreviewRow media={<Avatar name={s.name || "?"} uri={s.sellerAvatar} />} title={s.name || `#${s.sellerId ?? s.id}`}
                            meta={`${s.warehouses ?? 0} ${ph("depots")} · #${s.sellerId ?? s.id ?? "—"}`}
                            status={Number(s.verified) > 0 || s.status === "verified" ? "verified" : "pending"} />
                        </View>
                      ))
                    )}
                  </>
                );
              })()
            : null}

          {["beauty","services","autoparts"].includes(kind) && (() => {
            const metrics = items.filter(it=>it.label!=null && it.value!=null && !it.name && !it.businessName && !it.email);
            const details = moduleSection==="live" ? extra?.live?.bookings : moduleSection==="alerts" ? extra?.live?.alerts : extra?.[moduleSection ?? ""];
            const hasBusinesses = !moduleSection || ["businesses","providers","stores","pending"].includes(moduleSection);
            return <>
              <View style={styles.grid}>{metrics.filter(it=>it.value!=="—" || partialErrors.length).map(it=><ModuleMetric key={it.id} label={ph(it.label)} value={it.value}
                active={moduleSection===it.id}
                pending={(it.id==="pending" || it.id==="alerts" || it.id==="identity") && Number(it.value)>0}
                icon={({pending:"clock",reports:"flag",catalog:"package",businesses:"briefcase",providers:"users",stores:"shopping-bag",services:"scissors",appointments:"calendar",identity:"shield",categories:"grid",countries:"globe",live:"radio",alerts:"alert-triangle",local:"map-pin",digital:"monitor",bookings:"calendar",audit:"file-text"} as Record<string,any>)[it.id] ?? "grid"}
                onPress={it.value !== "—" ? ()=>{setModuleSection(moduleSection===it.id?null:it.id);setListQuery("");} : undefined}/>)}</View>
              <Text style={styles.sectionHeading}>{ph(metrics.find(it=>it.id===moduleSection)?.label ?? metrics[0]?.label ?? "")}</Text>
              <View style={{ marginBottom: 10 }}><SearchField value={listQuery} onChange={setListQuery} placeholder={ui.tr("find")}/></View>
              {!hasBusinesses && (Array.isArray(details) ? (() => {
                const localized = (row:any) => row[({ht:"nameHt",fr:"nameFr",es:"nameEs"} as Record<string,string>)[lang] ?? "nameEn"] || row.nameEn;
                const label = (row:any, i:number) => row.name||row.businessName||row.serviceName||row.title||row.canonicalName||localized(row)||row.label||row.reason||(row.action?humanize(row.action):null)||row.type||row.bookingRef||(row.countryCode?countryName(row.countryCode, lang):null)||`#${row.id??i+1}`;
                const rows = details.map((row:any,i:number)=>({row,i,title:String(label(row,i))})).filter(({row,title}:{row:any;title:string})=>!listQuery||[title,row.id,row.country,row.countryCode,row.status,row.customerName,row.personName,row.brand].filter(Boolean).join(" ").toLowerCase().includes(listQuery.toLowerCase()));
                if (!rows.length) return <Blank message={ph("Nothing here yet")} />;
                return rows.map(({row,i,title}:{row:any;i:number;title:string})=>{
                  const image = row.imageUrl || row.logoUrl || row.coverUrl || row.imageUrls?.[0];
                  const person = row.customerName || row.personName;
                  const avatar = row.customerName ? row.customerAvatar : row.personAvatar;
                  const status = row.status||row.verificationStatus||row.reviewStatus;
                  const when = moduleSection==="categories"||moduleSection==="countries" ? null : row.createdAt || row.startsAt;
                  return <View key={String(row.id??i)} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                    <PreviewRow title={title} status={status}
                      media={image ? <Thumb uri={image} size={52} /> : person ? <Avatar name={person} uri={avatar} /> : <TileIcon name={moduleSection==="countries"?"globe":moduleSection==="reports"?"flag":moduleSection==="identity"?"shield":"file-text"} />}
                      meta={[row.brand, row.country||(row.name||row.title?row.countryCode:null), row.city, when?formatWhen(when):null].filter(Boolean).join(" · ")}>
                      {!!person && (image ? <Person name={person} avatar={avatar} /> : <Text style={styles.meta}>{person}</Text>)}
                    </PreviewRow>
                  </View>;
                });
              })() : <Text style={styles.empty}>{ph("Unavailable")}</Text>)}
            </>;
          })()}

          {kind === "beauty" || kind === "services" || kind === "autoparts" || kind === "restaurants"
            ? items.filter(it=>kind==="restaurants" || (!(it.label!=null && it.value!=null && !it.name && !it.businessName && !it.email)
              && (!moduleSection || ["businesses","providers","stores","pending"].includes(moduleSection))
              && (moduleSection!=="pending" || ["pending","submitted","under_review","pending_review"].includes(String(it.status||it.applicationStatus||it.reviewStatus||"")))
              && (!listQuery || JSON.stringify(it).toLowerCase().includes(listQuery.toLowerCase()))))
              .map((it, i) => {
                if (kind === "restaurants" && it.label != null && it.value != null && !it.name && !it.businessName && !it.email && !it.href) {
                  return <ModuleMetric key={it.id??i} label={ph(it.label)} value={it.value}/>;
                }
                const title =
                  it.name ||
                  it.businessName ||
                  it.storeName ||
                  it.title ||
                  it.email ||
                  `${kind} #${it.id ?? i}`;
                const status = it.status || it.applicationStatus || it.reviewStatus || "—";
                const decidePath =
                  kind === "beauty"
                    ? `/beauty/admin/businesses/${it.id}/decide`
                    : kind === "services"
                      ? `/services/admin/businesses/${it.id}/decide`
                      : kind === "restaurants"
                        ? it.id === "open-native-mgmt" || it.id === "idv-pending"
                          ? null
                          : `/admin/restaurants/${it.id}/application`
                        : kind === "autoparts"
                          ? `/autoparts/admin/stores/${it.id}/review`
                          : null;
                if (kind === "restaurants" && it.href === "/admin/restaurants") {
                  return (
                    <Pressable
                      key={it.id ?? i}
                      style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}
                      onPress={() => router.push("/admin/restaurants" as any)}
                    >
                      <Text style={[styles.rowTitle, { color: surface.text }]}>Open Restaurant Management</Text>
                      <Text style={styles.meta}>Native Super Admin · identity · moderation</Text>
                    </Pressable>
                  );
                }
                return (
                  <View key={it.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                    <PreviewRow title={title} status={status}
                      media={<Thumb uri={it.logoUrl || it.coverUrl || it.imageUrl} icon={def?.icon ?? "shopping-bag"} />}
                      meta={`${[it.city, it.country || it.countryCode].filter(Boolean).join(", ") || "—"} · #${it.id ?? "—"}`} />
                    <Person name={it.ownerName} avatar={it.ownerAvatar} role={ph("Owner")} />
                    {decidePath && (kind === "beauty" ? isAdmin : isSuperAdmin) ? (
                      <View style={styles.actions}>
                        {status !== "approved" && <ActionChip
                          label="Approve"
                          tone="ok"
                          disabled={!isAdmin || busyId === `v-${kind}-${it.id}`}
                          onPress={() =>
                            void runAction(`v-${kind}-${it.id}`, decidePath, {
                              method: kind === "restaurants" ? "PATCH" : "POST",
                              body:
                                kind === "restaurants"
                                  ? { decision: "approved" }
                                  : { decision: "approve" },
                              confirm: ask("Approve", title),
                            })
                          }
                        />}
                        {((kind === "beauty" || kind === "services") ? ["under_review", "approved", "submitted"].includes(String(status)) : status !== "rejected") && <ActionChip
                          label="Reject"
                          tone="danger"
                          disabled={!isAdmin || busyId === `v-${kind}-${it.id}`}
                          onPress={() =>
                            void runAction(`v-${kind}-${it.id}`, decidePath, {
                              method: kind === "restaurants" ? "PATCH" : "POST",
                              body:
                                kind === "restaurants"
                                  ? { decision: "rejected", note: "Rejected from native Flexa Control" }
                                  : {
                                      decision: "reject",
                                      reason: "Rejected from native Flexa Control",
                                    },
                              confirm: ask("Reject", title),
                            })
                          }
                        />}
                        {kind === "restaurants" && it.id ? (
                          <ActionChip
                            label="Open"
                            tone="ok"
                            disabled={false}
                            onPress={() => router.push(`/admin/restaurant/${it.id}` as any)}
                          />
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })
            : null}
          {["beauty","services","autoparts"].includes(kind) && !error && (!moduleSection || ["businesses","providers","stores","pending"].includes(moduleSection))
            && !items.some(it => !(it.label!=null && it.value!=null && !it.name && !it.businessName && !it.email)
              && (moduleSection!=="pending" || ["pending","submitted","under_review","pending_review"].includes(String(it.status||it.applicationStatus||it.reviewStatus||"")))
              && (!listQuery || JSON.stringify(it).toLowerCase().includes(listQuery.toLowerCase())))
            && <Blank message={ph("Nothing here yet")} />}

          {kind === "users"
            ? visibleItems.map((u) => (
                <React.Fragment key={u.id}>
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={<Avatar name={u.name||u.email||"?"} uri={u.avatar} size={52} online={!!u.isOnline} />} title={u.name || u.email || `#${u.id}`}
                    meta={[u.email, u.country].filter(Boolean).join(" · ")} onPress={() => setSelected(u.id)}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
                      <RoleBadge role={u.isSuperAdmin ? "superadmin" : u.role} />
                      {u.isVerified && <Feather name="check-circle" size={14} color={ui.green} />}
                      {(u.isBanned || u.isRestricted) && <Status value={u.isBanned ? "blocked" : "suspended"} />}
                    </View>
                  </PreviewRow>
                </View>
                {selected === u.id && <UserProfileSheet user={u} close={() => setSelected(null)} canViewDocuments={isSuperAdmin}
                  onVerification={isAdmin ? ({ action, reason }) => void runAction(`u-${u.id}`, `/admin/users/${u.id}/${action === "unverify" ? "unverify" : "verify"}`, {
                    body: action === "reject" ? { decision: "reject", reason } : action === "unverify" ? { reason } : {},
                    confirm: ask(action === "verify" ? "Verify" : action === "reject" ? "Reject" : "Unverify", u.name || u.email),
                  }) : undefined}>
                  <AccountModerationStatus user={u} />
                  {canModerate(u) && <View style={styles.actions}>
                    {u.isBanned ? (
                      <ActionChip
                        label="Unban"
                        tone="ok"
                        disabled={busyId === `u-${u.id}` || !isAdmin}
                        onPress={() =>
                          void runAction(`u-${u.id}`, `/admin/users/${u.id}/unban`, {
                            confirm: ask("Unban", u.name || u.email),
                          })
                        }
                      />
                    ) : (
                      <ActionChip
                        label="Ban"
                        tone="danger"
                        disabled={busyId === `u-${u.id}` || !isAdmin}
                        onPress={() => { setSelected(null); openUserModeration(u, "ban"); }}
                      />
                    )}
                    {(!u.isBanned || u.isRestricted) && <ActionChip
                      label={u.isRestricted ? "Unrestrict" : "Restrict"}
                      disabled={busyId === `u-${u.id}`}
                      onPress={() => { if (u.isRestricted) { void runAction(`u-${u.id}`, `/admin/users/${u.id}/unrestrict`); return; } setSelected(null); openUserModeration(u, "restrict"); }}
                    />}
                  </View>}
                  <ActionChip label="View activity" onPress={() => { setSelected(null); router.push(`/admin/activity?userId=${u.id}` as any); }} />
                </UserProfileSheet>}
                </React.Fragment>
              ))
            : null}

          {kind === "listings"
            ? visibleItems.map((l) => (
                <ListingRecord key={l.id} row={l} testID={`admin-listings-card-${l.id}`} open={selected===l.id}
                   select={()=>setSelected(l.id)} close={()=>setSelected(null)}>
                  <Text style={styles.meta}>
                    #{l.id} · {l.country || "—"} · {ui.tr(l.status||"—")}
                    {l.isBoosted ? ` · ${ph("Boosted")}` : ""}
                    {l.isFeatured ? ` · ${ph("Featured")}` : ""}
                  </Text>
                  {isAdmin && <ListingDecisions
                    id={Number(l.id)}
                    title={l.title || "#" + l.id}
                    rejected={l.moderationStatus === "rejected"}
                    disabled={busyId != null}
                    onComplete={()=>{setSelected(null);void load("refresh");}}
                  />}
                  <View style={styles.actions}>
                    {isAdmin && <>
                    <ActionChip
                      label={t("admin_listings_feature") || "Feature"}
                      tone="ok"
                      disabled={!isAdmin || busyId === `l-${l.id}`}
                      onPress={() =>
                        void runAction(`l-${l.id}`, `/admin/listings/${l.id}/feature`, {
                          method: "POST",
                          body: { featured: !l.isFeatured },
                        })
                      }
                    />
                    <ActionChip
                      label={t("admin_listings_boost7d") || "Boost 7d"}
                      tone="ok"
                      disabled={!isAdmin || busyId === `l-boost-${l.id}`}
                      onPress={() =>
                        void runAction(`l-boost-${l.id}`, `/admin/listings/${l.id}/boost`, {
                          method: "POST",
                          body: { days: 7 },
                          confirm: ask(t("admin_listings_boost7d") || "Boost 7d", l.title || `#${l.id}`),
                        })
                      }
                    />
                    <ActionChip
                      label={t("admin_listings_boost3d") || "Boost 3d"}
                      disabled={!isAdmin || busyId === `l-boost3-${l.id}`}
                      onPress={() =>
                        void runAction(`l-boost3-${l.id}`, `/admin/listings/${l.id}/boost`, {
                          method: "POST",
                          body: { days: 3 },
                        })
                      }
                    />
                    </>}
                    {l.status !== "removed" && <ActionChip
                      label={t("admin_listings_suspend") || "Suspend"}
                      tone="danger"
                      disabled={busyId === `l-sus-${l.id}`}
                      onPress={() =>
                        void runAction(`l-sus-${l.id}`, `/admin/moderation/${l.id}/suspend`, {
                          method: "POST",
                          body: { reason: "Suspended from native Flexa Control" },
                          confirm: ask(t("admin_listings_suspend") || "Suspend", l.title || `#${l.id}`),
                        })
                      }
                    />}
                    {l.status !== "removed" && <ActionChip
                      label={t("admin_listings_remove") || "Remove"}
                      tone="danger"
                      disabled={busyId === `l-${l.id}`}
                      onPress={() =>
                        void runAction(`l-${l.id}`, `/admin/listings/${l.id}/remove`, {
                          confirm: ask(t("admin_listings_remove") || "Remove", l.title || `#${l.id}`),
                        })
                      }
                    />}
                    {!l.isVideoOnly && l.status !== "removed" && l.status !== "hidden" && <ActionChip
                      label={t("admin_listings_open") || "Open"}
                      onPress={()=>{setSelected(null);router.push(`/listing/${l.id}`);}}
                    />}
                  </View>
                </ListingRecord>
              ))
            : null}

          {kind === "moderation" && items.length > 0 ? (
            <>
              {filter==="pending"&&<Pressable style={[styles.row,{alignItems:"center"}]} accessibilityRole="button"
                onPress={()=>setBulk(!bulk)} accessibilityState={{expanded:bulk}}>
                <TileIcon name="check-square"/>
                <Text style={[styles.rowTitle,{flex:1}]}>{ph("Bulk review")} · {visibleIds.length}</Text>
                <Feather name={bulk?"chevron-up":"chevron-down"} color={ui.green} size={18}/>
              </Pressable>}
              {bulk&&filter==="pending"&&<View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <Text style={[styles.rowTitle, { color: surface.text }]}>{ph("Bulk review")} · {visibleIds.length}</Text>
                <TextInput accessibilityLabel={ui.tr("rejectReason")} style={[styles.input,{color:surface.text}]} multiline maxLength={450} placeholderTextColor={surface.muted} placeholder={ui.tr("rejectReason")} value={rejectNotes["bulk"]??""} onChangeText={value=>setRejectNotes(prev=>({...prev,["bulk"]:value}))}/>
                    <View style={styles.actions}>
                  <ActionChip
                    label="Approve all shown"
                    tone="ok"
                    disabled={!!busyId || refreshing || !visibleIds.length}
                    onPress={() =>
                      void runAction("bulk-mod", "/admin/moderation/bulk", {
                        method: "POST",
                        body: {
                          action: "approve",
                          ids: visibleIds,
                        },
                        confirm: ask("Approve all shown", visibleIds.length),
                      })
                    }
                  />
                  <ActionChip
                    label="Reject all shown"
                    tone="danger"
                    disabled={!rejectNotes["bulk"]?.trim() || !!busyId || refreshing || !visibleIds.length}
                    onPress={() =>
                      void runAction("bulk-mod", "/admin/moderation/bulk", {
                        method: "POST",
                        body: {
                          action: "reject",
                          ids: visibleIds,
                          reason: rejectNotes["bulk"]?.trim(),
                        },
                        confirm: ask("Reject all shown", visibleIds.length),
                      })
                    }
                  />
                </View>
              </View>}
              {visibleItems.map((m, i) => {
                const id = m.listingId ?? m.id;
                return (
                  <ListingRecord key={m.id??i} row={m} open={selected===id} select={()=>setSelected(id)} close={()=>setSelected(null)}>
                    <Text style={styles.meta}>
                      #{id} ·{" "}
                      {formatWhen(m.createdAt)}
                      {m.moderationReason || m.aiReason
                        ? ` · ${m.moderationReason || m.aiReason}`
                        : ""}
                    </Text>
                    {filter==="pending"&&<>
                    <TextInput accessibilityLabel={ui.tr("rejectReason")} style={[styles.input,{color:surface.text}]} multiline maxLength={450} placeholderTextColor={surface.muted} placeholder={ui.tr("rejectReason")} value={rejectNotes[String(id)]??""} onChangeText={value=>setRejectNotes(prev=>({...prev,[String(id)]:value}))}/>
                    <View style={[styles.actions,{flexDirection:"row-reverse"}]}>
                      <ActionChip wide
                        label={ui.tr("approve")}
                        tone="ok"
                        disabled={!id || !!busyId || refreshing}
                        onPress={() => void runAction(`m-${id}`, `/admin/moderation/${id}/approve`)}
                      />
                      <ActionChip wide
                        label={ui.tr("reject")}
                        tone="danger"
                        disabled={!rejectNotes[String(id)]?.trim() || !id || !!busyId || refreshing}
                        onPress={() =>
                          void runAction(`m-${id}`, `/admin/moderation/${id}/reject`, {
                            body: { reason: rejectNotes[String(id)]?.trim() },
                            confirm: ask("Reject", m.title || `#${id}`),
                          })
                        }
                      />
                    </View></>}
                    <View style={styles.actions}>
                      <ActionChip
                        label={t("admin_listings_suspend") || "Suspend"}
                        tone="danger"
                        disabled={!id || busyId === `m-sus-${id}`}
                        onPress={() =>
                          void runAction(`m-sus-${id}`, `/admin/moderation/${id}/suspend`, {
                            method: "POST",
                            body: { reason: "Suspended from native Flexa Control" },
                            confirm: ask(t("admin_listings_suspend") || "Suspend", m.title || `#${id}`),
                          })
                        }
                      />
                      {isAdmin && <ActionChip
                        label={t("admin_listings_boost7d") || "Boost 7d"}
                        tone="ok"
                        disabled={!id || !isAdmin || busyId === `m-boost-${id}`}
                        onPress={() =>
                          void runAction(`m-boost-${id}`, `/admin/listings/${id}/boost`, {
                            method: "POST",
                            body: { days: 7 },
                            confirm: ask(t("admin_listings_boost7d") || "Boost 7d", m.title || `#${id}`),
                          })
                        }
                      />}
                    </View>
                  </ListingRecord>
                );
              })}
            </>
          ) : null}

          {kind === "orders" && visibleItems.map(order => (
            <React.Fragment key={order.id}>
              <MoneyRecord title={order.listingTitle || order.orderRef}
                subtitle={[order.buyer?.name, order.orderRef].filter(Boolean).join(" · ")}
                name={order.buyer?.name} avatar={order.buyer?.avatar} thumbnail={order.listingImage}
                status={order.orderStatus || "—"} amount={amountText(order.amount, order.currency || "USD")}
                onPress={() => setSelected(order.id)} />
              {selected === order.id && <ControlSheet title={ph("Order details")} close={() => setSelected(null)}>
                <PreviewRow media={<Thumb uri={order.listingImage} size={72} zoom />} title={order.listingTitle || order.orderRef}
                  meta={`${order.orderRef} · ${formatWhen(order.createdAt)}`} />
                <View style={styles.record}>
                  <Text style={[styles.statValue, { flex: 1 }]}>{amountText(order.amount, order.currency || "USD")}</Text>
                  <Status value={order.orderStatus || "—"} />
                </View>
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Person name={order.buyer?.name} avatar={order.buyer?.avatar} role={ph("Buyer")} />
                  <Person name={order.seller?.name} avatar={order.seller?.avatar} role={ph("Seller")} />
                  <Person name={order.delivery?.driverUserName || order.driverName} avatar={order.delivery?.driverUserAvatar} role={ph("Driver")} />
                </View>
                <Field label={ph("Payment")} value={humanize(order.paymentMethod) || "—"} />
                {!!order.delivery?.status && <Field label={ph("Delivery")} value={ui.tr(order.delivery.status, humanize(order.delivery.status))} />}
                <Field label={ph("Address")} value={[order.shippingCity, order.shippingRegion, order.listingCountry].filter(Boolean).join(", ") || "—"} />
                <View style={styles.actions}>
                  {!!order.listingId && <ActionChip label="Open product" onPress={() => { setSelected(null); router.push(`/listing/${order.listingId}`); }} />}
                  {isSuperAdmin && !["cancelled", "completed", "return_refunded", "delivered"].includes(order.orderStatus) &&
                    <ActionChip label="Cancel order" tone="danger" disabled={!!busyId}
                      onPress={() => void runAction(`order-${order.id}`, `/admin/orders/${order.id}/cancel`, { confirm: ask("Cancel order", order.orderRef) })} />}
                </View>
              </ControlSheet>}
            </React.Fragment>
          ))}
          {["payments","refunds","stripe"].includes(kind) && visibleItems.map(raw => {
            const p = kind === "stripe" ? { ...raw, listingTitle: raw.listing?.title, listingImage: raw.listing?.image,
              userName: raw.buyer?.name || raw.user?.name, userAvatar: raw.buyer?.avatar || raw.user?.avatar } : raw;
            const amount = amountText(kind==="stripe"?p.amountCents/100:p.amount,p.currency||"USD");
            const status = (kind === "stripe" ? p.status || p.paymentStatus : p.paymentStatus||p.status) || "—";
            const method = humanize(p.paymentMethod||p.type||"—");
            return (
            <React.Fragment key={p.id}>
              <MoneyRecord title={p.listingTitle || p.userName || ui.tr("payments")+" #"+p.id}
                subtitle={[p.listingTitle ? p.userName : null, method, "#"+p.id].filter(Boolean).join(" · ")}
                name={p.userName} avatar={p.userAvatar} thumbnail={p.listingImage}
                status={status} amount={amount}
                onPress={()=>setSelected(p.id)}/>
              {selected===p.id&&<ControlSheet title={ui.tr("paymentDetail")} close={()=>{setSelected(null);setReview(null);setCode("");setReason("");setReference("");}}>
              <PreviewRow media={p.listingImage ? <Thumb uri={p.listingImage} size={64} zoom /> : <TileIcon name="credit-card" />}
                title={p.listingTitle || `${ph("Payment")} #${p.id}`} meta={`#${p.id} · ${method} · ${formatWhen(p.createdAt)}`} />
              <View style={styles.record}>
                <Text style={[styles.statValue, { flex: 1 }]}>{amount}</Text>
                <Status value={status} />
              </View>
              <Person name={p.userName} avatar={p.userAvatar} role={ph("Buyer")} />
              <Person name={p.seller?.name} avatar={p.seller?.avatar} role={ph("Seller")} />
              {kind === "payments" && finance && p.status === "pending" &&
                <ActionChip label={p.stripeManaged ? "Check with Stripe" : "Review receipt"} onPress={() => reviewPayment(p.id,false)} />}
              {kind === "payments" && isSuperAdmin && p.status === "completed" && p.stripeManaged === false && Number(p.amount) > 0 &&
                <ActionChip label="Record offline refund" tone="danger" onPress={() => reviewPayment(p.id,true)} />}
              {kind === "payments" && finance && review?.id === p.id && <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                {review?.refund && <Text style={styles.meta}>{ph("Only record funds already returned. This action does not transfer money.")}</Text>}
                {!p.stripeManaged && <>
                  <TextInput style={styles.input} placeholder={ph("Receipt reference")} placeholderTextColor={surface.muted} value={reference} onChangeText={setReference} maxLength={100} />
                  <TextInput style={styles.input} placeholder={ph("Reason (at least 10 characters)")} placeholderTextColor={surface.muted} value={reason} onChangeText={setReason} maxLength={350} multiline />
                </>}
                <TextInput style={styles.input} placeholder={ph("MFA code if enrolled")} placeholderTextColor={surface.muted} value={code} onChangeText={setCode} secureTextEntry />
                <View style={styles.actions}>
                  <ActionChip label="Cancel" onPress={() => { setReview(null); setCode(""); }} />
                  <ActionChip label="Confirm" disabled={!!busyId || (!p.stripeManaged && (!reference.trim() || reason.trim().length < 10))}
                    onPress={() => void runAction(`payment-${p.id}`, `/admin/payments/${p.id}/${review?.refund ? "refund" : "mark-verified"}`, {
                      confirm: ask(review?.refund ? "Record offline refund" : "Verify", `#${p.id} · ${amount}`),
                      body: {mfaCode:code.trim() || undefined, ...(review?.refund
                        ? {reason: reason.trim() + " · " + reference.trim()}
                        : {evidenceReason:reason.trim(), evidenceRef:reference.trim()})},
                    })} />
                </View>
              </View>}
              {kind === "payments" && isSuperAdmin && p.stripeManaged &&
                <ActionChip label="Stripe transactions" onPress={()=>{setSelected(null);router.push("/admin/stripe-transactions" as any);}} />}
              </ControlSheet>}
            </React.Fragment>
          );})}
          {amounts && (page > 1 || (kind === "stripe" ? page < extra?.totalPages : items.length >= 50)) && <View style={styles.pager}>
            <ActionChip label="Previous" disabled={page === 1} onPress={() => setPage(page - 1)} />
            <Text style={styles.meta}>{ui.tr("page")} {page}</Text>
            <ActionChip label="Next" disabled={kind === "stripe" ? !(page < extra?.totalPages) : items.length < 50} onPress={() => setPage(page + 1)} />
          </View>}
          {kind === "ai" && extra && <>
            <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              <PreviewRow media={<TileIcon name="cpu" amber={!extra.primaryProvider} />} title={extra.primaryProvider ? humanize(extra.primaryProvider) : ph("Not configured")}
                meta={`${ph("AI provider")} · ${ph(extra.masterEnabled ? "Enabled" : "Disabled")}`} />
              {!!extra.activeModel && <Field label={ph("Model")} value={String(extra.activeModel)} />}
              {([["Gemini", extra.geminiConfigured], ["Anthropic", extra.anthropicConfigured], ["Groq", extra.groqConfigured], ["OpenAI", extra.openaiConfigured]] as [string, boolean][]).map(([name, ok]) => (
                <Field key={name} label={name} value={ph(ok ? "Operational" : "Not configured")} strong={!!ok} />
              ))}
            </View>
            {Array.isArray(extra.capabilities) && extra.capabilities.length > 0 && <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              <Text style={styles.rowTitle}>{ph("Capabilities")}</Text>
              <View style={styles.actions}>{extra.capabilities.map((cap: string) => <View key={cap} style={[styles.tag, { backgroundColor: ui.mint }]}><Text style={{ color: ui.green, fontSize: 12, fontWeight: "700" }}>{humanize(cap)}</Text></View>)}</View>
            </View>}
          </>}
          {kind === "activity" && <>
            {activityId != null && <View style={[styles.actions, { marginBottom: 10 }]}><ActionChip label="All users" onPress={() => { setFocusId(null); setActivityId(null); }} /></View>}
            {extra && <>
              {extra.user && <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <PreviewRow media={<Avatar name={extra.user.name || extra.user.email || "?"} uri={extra.user.avatar} size={52} />} title={extra.user.name || extra.user.email || `#${activityId}`}
                  meta={[extra.user.email, extra.user.country].filter(Boolean).join(" · ")} />
              </View>}
              <View style={styles.grid}>
                <ModuleMetric label={ph("Listings")} value={extra.listings.length} icon="package" />
                <ModuleMetric label={ph("Purchases")} value={extra.purchases.length} icon="shopping-cart" />
                <ModuleMetric label={ph("Sales")} value={extra.sales.length} icon="dollar-sign" />
              </View>
              {extra.listings.length > 0 && <Text style={styles.sectionHeading}>{ph("Listings")}</Text>}
              {extra.listings.slice(0, 10).map((l: any) => <View key={`l-${l.id}`} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <PreviewRow media={<Thumb uri={l.thumbnail} size={48} />} title={l.title || `#${l.id}`} meta={amountText(l.price, l.currency || "USD")} status={l.status}
                  onPress={() => router.push(`/admin/listings?listingId=${l.id}` as any)} />
              </View>)}
              {(["purchases", "sales"] as const).map((key) => extra[key].length > 0 && <React.Fragment key={key}>
                <Text style={styles.sectionHeading}>{ph(key === "purchases" ? "Purchases" : "Sales")}</Text>
                {extra[key].slice(0, 10).map((tx: any) => <View key={`${key}-${tx.id}`} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={<Thumb uri={tx.listingImage} size={48} icon="credit-card" />} title={tx.listingTitle || tx.description || `#${tx.id}`}
                    meta={`${amountText(tx.amount, tx.currency || "USD")} · ${formatWhen(tx.createdAt)}`} status={tx.paymentStatus} />
                </View>)}
              </React.Fragment>)}
              {visibleItems.length > 0 && <Text style={styles.sectionHeading}>{ph("Sign-in history")}</Text>}
            </>}
            {visibleItems.map((row,i) => <View key={row.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              {activityId == null ? <PreviewRow media={<Avatar name={row.name || row.email || "?"} uri={row.avatar} />} title={row.name || row.email || `#${row.id}`}
                meta={[row.email, row.country].filter(Boolean).join(" · ")} onPress={() => { setListQuery(""); setListPage(1); setActivityId(row.id); }} /> :
                <PreviewRow media={<TileIcon name="log-in" />} title={humanize(row.action) || ph("Sign-in history")} meta={[formatWhen(row.createdAt), row.browser, row.device].filter(Boolean).join(" · ")} />}
            </View>)}
          </>}

          {kind === "boosts"
            ? visibleItems.map((b) => {
                const thumb = adminPromoMediaSource(b.posterUrl || b.listingImage, token);
                return (
                <View key={b.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]} testID={`admin-boost-card-${b.id}`}>
                  <View style={styles.record}>
                    {thumb ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={!b.hasVideo}
                        onPress={() => setWatchingBoost({ id: Number(b.id), title: b.title || b.listingTitle, playUrl: b.boostVideoUrl, posterUrl: b.posterUrl })}
                      >
                        <Image source={thumb} style={{ width: 64, height: 64, borderRadius: 10, backgroundColor: "#0F172A" }} />
                      </Pressable>
                    ) : <TileIcon name="zap" />}
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={[styles.rowTitle, { color: surface.text }]} numberOfLines={2}>
                        {b.title || b.listingTitle || `Boost #${b.id}`}
                      </Text>
                      <Person name={b.sellerName} avatar={b.sellerAvatar} />
                      <Text style={styles.meta}>
                        #{b.id} · {formatWhen(b.createdAt)}{b.price != null ? ` · ${amountText(b.price, "USD")}` : ""}
                      </Text>
                      <Status value={b.status || b.paymentStatus || "pending"} />
                    </View>
                  </View>
                  {b.paymentStatus === "pending_review" && <View style={styles.actions}>
                    <ActionChip
                      label={ui.tr("approve")}
                      tone="ok"
                      disabled={!isAdmin || busyId === `b-${b.id}`}
                      onPress={() => void runAction(`b-${b.id}`, `/admin/boosts/${b.id}/approve`)}
                    />
                    <ActionChip
                      label={ui.tr("reject")}
                      tone="danger"
                      disabled={!isAdmin || busyId === `b-${b.id}`}
                      onPress={() =>
                        void runAction(`b-${b.id}`, `/admin/boosts/${b.id}/reject`, {
                          body: { reason: "Rejected from native Flexa Control" },
                        })
                      }
                    />
                  </View>}
                </View>
                );
              })
            : null}

          {supportList && visibleItems.map((thread) => (
            <SupportTicketCard key={thread.id} row={thread} onPress={() => router.push(`/admin/support/${thread.id}` as any)} />
          ))}

          {kind === "promo-videos"
            ? visibleItems.map((v, i) => {
                const id = v.id ?? v.boostId;
                const playUrl =
                  v.boostVideoUrl || v.playUrl || v.videoUrl || v.listingBoostVideoUrl || null;
                const hasVideo = !!(v.hasVideo || playUrl);
                const poster = v.posterUrl || v.listingImage || (Array.isArray(v.images) ? v.images[0] : null);
                return (
                  <View key={id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]} testID={`admin-promo-card-${id}`}>
                    <Text style={[styles.rowTitle, { color: surface.text }]}>
                      {v.title || v.listingTitle || `Boost campaign #${id}`}
                    </Text>
                    <Person name={v.sellerName} avatar={v.sellerAvatar} />
                    <View style={styles.record}>
                      <Text style={[styles.meta, { flex: 1 }]}>{v.listingCountry || v.country || "—"} · #{id}</Text>
                      <Status value={v.status || v.paymentStatus || "pending"} />
                    </View>
                    <AdminPromoVideoThumbRow
                      boostId={Number(id)}
                      hasVideo={hasVideo}
                      posterUrl={poster}
                        videoUrl={playUrl}
                      onWatch={() =>
                        setWatchingBoost({
                          id: Number(id),
                          title: v.title || v.listingTitle,
                          // Prefer server-resolved stream; player refreshes via GET /admin/boosts/:id/video
                          playUrl,
                          posterUrl: poster,
                        })
                      }
                    />
                    {v.paymentStatus !== "pending_review" && v.listingId && v.listingModerationStatus !== "rejected" && (
                      <TextInput
                        accessibilityLabel={ui.tr("rejectReason")}
                        style={[styles.input, { color: surface.text }]}
                        multiline
                        maxLength={450}
                        placeholderTextColor={surface.muted}
                        placeholder={ui.tr("rejectReason")}
                        value={rejectNotes[`v-${id}`] ?? ""}
                        onChangeText={(value) => setRejectNotes((prev) => ({ ...prev, [`v-${id}`]: value }))}
                      />
                    )}
                    <View style={styles.actions}>
                      {v.paymentStatus === "pending_review" ? <>
                      <ActionChip
                        label={t("admin_promo_approve") || "Approve"}
                        tone="ok"
                        disabled={!id || busyId === `v-${id}` || !isAdmin}
                        onPress={() =>
                          void runAction(`v-${id}`, `/admin/boosts/${id}/approve`, {
                            confirm: t("admin_promo_approveConfirm") || "Approve this promotional campaign?",
                          })
                        }
                      />
                      <ActionChip
                        label={t("admin_promo_reject") || "Reject"}
                        tone="danger"
                        disabled={!id || busyId === `v-${id}` || !isAdmin}
                        onPress={() =>
                          void runAction(`v-${id}`, `/admin/boosts/${id}/reject`, {
                            body: { reason: "Rejected from native Flexa Control" },
                            confirm: t("admin_promo_rejectConfirm") || "Reject this promotional campaign?",
                          })
                        }
                      />
                      </> : v.listingId && v.listingModerationStatus !== "rejected" ? (
                        <ActionChip
                          label={ui.tr("rejectVideo")}
                          tone="danger"
                          disabled={busyId === `v-${id}` || !isAdmin || (rejectNotes[`v-${id}`]?.trim().length ?? 0) < 3}
                          onPress={() =>
                            void runAction(`v-${id}`, `/admin/videos/${v.listingId}/reject`, {
                              body: { reason: rejectNotes[`v-${id}`]?.trim() },
                              confirm: t("admin_promo_rejectConfirm") || "Reject this promotional campaign?",
                            })
                          }
                        />
                      ) : null}
                      {v.listingId && !v.isVideoOnly && v.listingStatus !== "hidden" ? (
                        <ActionChip
                          label={t("admin_promo_openListing") || "Open listing"}
                          onPress={() => router.push(`/listing/${v.listingId}`)}
                        />
                      ) : null}
                    </View>
                  </View>
                );
              })
            : null}

          {watchingBoost ? (
            <AdminPromoVideoPlayer
              boostId={watchingBoost.id}
              visible
              title={watchingBoost.title}
              initialPlayUrl={watchingBoost.playUrl}
              posterUrl={watchingBoost.posterUrl}
              onClose={() => setWatchingBoost(null)}
            />
          ) : null}

          {kind === "team"
            ? visibleItems.map((u) => (
                <View key={u.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={<Avatar name={u.name||u.email||"?"} uri={u.avatar} size={52} />} title={u.name || u.email || `#${u.id}`}
                    meta={`${ph("Assigned area")} · ${staffScope(u) || ui.tr("global")}`} onPress={() => setSelected(u.id)}>
                    <View style={{ marginTop: 4 }}><RoleBadge role={u.isSuperAdmin ? "superadmin" : u.role || "admin"} /></View>
                  </PreviewRow>
                  {selected === u.id && <UserProfileSheet user={u} close={() => setSelected(null)}>
                    <ActionChip label="View activity" onPress={() => { setSelected(null); router.push(`/admin/activity?userId=${u.id}` as any); }} />
                  </UserProfileSheet>}
                </View>
              ))
            : null}

          {kind === "security"
            ? visibleItems.map((log, i) => (
                <View key={log.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={<Avatar name={log.adminName || "?"} uri={log.adminAvatar} />} title={humanize(log.action || log.type) || "—"}
                    meta={`${log.adminName || `#${log.adminId ?? "—"}`} · ${formatWhen(log.createdAt)}`} />
                  {!!log.details && <Text style={styles.meta}>{String(log.details)}</Text>}
                </View>
              ))
            : null}

{kind==="deliveries"?<AdminHandoffs/>:null}
          {kind==="deliveries" && reviewId ? <ActionChip label={`#${reviewId} · ${ui.tr("deliveries")} ×`} onPress={()=>router.replace("/admin/deliveries" as any)}/> : null}
          {kind === "deliveries"
            ? visibleItems.map((d, i) => (
                <View key={d.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  {deliverySummary(d)}
                  {deliveryReviewActions(d)}
                </View>
              ))
            : null}

          {kind === "loans"
            ? visibleItems.map((loan) => (
                <View key={loan.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>
                    Loan #{loan.id} · {loan.userName || loan.email || `user ${loan.userId}`}
                  </Text>
                  <Text style={styles.meta}>
                    {loan.status || "—"} · {money(loan.amountRequested ?? loan.amount ?? 0)} ·{" "}
                    {loan.termMonths ? `${loan.termMonths} mo` : ""} · {formatWhen(loan.createdAt)}
                  </Text>
                  <View style={styles.actions}>
                    <ActionChip
                      label="Approve"
                      tone="ok"
                      disabled={!isAdmin || busyId === `loan-${loan.id}`}
                      onPress={() =>
                        void runAction(`loan-${loan.id}`, `/admin/loans/${loan.id}`, {
                          method: "PATCH",
                          body: { status: "approved" },
                          confirm: `Approve loan #${loan.id}?`,
                        })
                      }
                    />
                    <ActionChip
                      label="Reject"
                      tone="danger"
                      disabled={!isAdmin || busyId === `loan-${loan.id}`}
                      onPress={() =>
                        void runAction(`loan-${loan.id}`, `/admin/loans/${loan.id}`, {
                          method: "PATCH",
                          body: { status: "rejected", reviewerNote: "Rejected from native Flexa Control" },
                          confirm: `Reject loan #${loan.id}?`,
                        })
                      }
                    />
                  </View>
                </View>
              ))
            : null}

          {kind === "flex-card" ? (
            <>
              {extra?.totalOutstandingUsd != null ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={styles.statLabel}>Total outstanding</Text>
                  <Text style={styles.statValue}>{money(extra.totalOutstandingUsd)}</Text>
                </View>
              ) : null}
              {visibleItems.map((u) => (
                <View key={u.userId ?? u.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{u.name || u.email || `User ${u.userId ?? u.id}`}</Text>
                  <Text style={styles.meta}>
                    Debt {money(u.debtUsd ?? u.outstandingUsd ?? u.balance ?? 0)}
                    {u.isBlocked ? " · blocked" : ""}
                  </Text>
                  <View style={styles.actions}>
                    {u.isBlocked ? (
                      <ActionChip
                        label="Unblock"
                        tone="ok"
                        disabled={!isAdmin || busyId === `fc-${u.userId ?? u.id}`}
                        onPress={() =>
                          void runAction(`fc-${u.userId ?? u.id}`, "/admin/flex-card/unblock", {
                            body: { userId: u.userId ?? u.id },
                            confirm: `Unblock Flex Card for ${u.email || u.name}?`,
                          })
                        }
                      />
                    ) : (
                      <ActionChip
                        label="Block"
                        tone="danger"
                        disabled={!isAdmin || busyId === `fc-${u.userId ?? u.id}`}
                        onPress={() =>
                          void runAction(`fc-${u.userId ?? u.id}`, "/admin/flex-card/block", {
                            body: { userId: u.userId ?? u.id, reason: "Blocked from native Flexa Control" },
                            confirm: `Block Flex Card for ${u.email || u.name}?`,
                          })
                        }
                      />
                    )}
                  </View>
                </View>
              ))}
            </>
          ) : null}

          {kind === "transactions" ? (
            <>
              {extra?.count != null || extra?.totalIn != null ? (
                <View style={styles.grid}>
                  {extra.count != null ? (
                    <View style={styles.stat}>
                      <Text style={styles.statLabel}>Count</Text>
                      <Text style={styles.statValue}>{String(extra.count)}</Text>
                    </View>
                  ) : null}
                  {extra.totalIn != null ? (
                    <View style={styles.stat}>
                      <Text style={styles.statLabel}>In</Text>
                      <Text style={styles.statValue}>{money(extra.totalIn)}</Text>
                    </View>
                  ) : null}
                  {extra.totalOut != null ? (
                    <View style={styles.stat}>
                      <Text style={styles.statLabel}>Out</Text>
                      <Text style={styles.statValue}>{money(extra.totalOut)}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {visibleItems.map((tx, i) => (
                <View key={tx.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>
                    {tx.type || tx.direction || "Tx"} · {money(tx.amountUsd ?? tx.amount ?? 0)}
                  </Text>
                  <Text style={styles.meta}>
                    {tx.userEmail || tx.userName || tx.userId || "—"} · {formatWhen(tx.createdAt)}
                  </Text>
                </View>
              ))}
            </>
          ) : null}

          {kind === "driver-applications"
            ? visibleItems.map((app) => {
                const name = [app.firstName, app.lastName].filter(Boolean).join(" ") || app.userName || app.userEmail || `#${app.id}`;
                const vehicle = [humanize(app.vehicleType), app.vehicleBrand, app.vehicleModel, app.vehicleYear, app.licensePlateNumber].filter(Boolean).join(" · ");
                const docs = ([
                  ["Identity document", app.photoNationalId], ["Selfie", app.selfiePhotoUrl || app.facePhotoFront || app.photoFront],
                  ["Selfie", app.facePhotoHoldingId || app.photoIdSelfie], ["License", app.photoLicenseFront], ["License", app.photoLicenseBack],
                  ["Registration", app.photoVehicleRegistration], ["Insurance", app.photoVehicleInsurance],
                  ["Vehicle", app.photoVehicleFront], ["Vehicle", app.photoVehicleSide], ["Vehicle", app.photoVehicleBack], ["Plate", app.photoLicensePlate],
                ] as [string, string | null][]).filter(([, uri]) => !!uri);
                const open = selected === app.id;
                const pending = !["approved", "rejected", "draft"].includes(app.status);
                return (
                <View key={app.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={<Avatar name={name} uri={app.userAvatar} size={48} />} title={name}
                    meta={[[app.city, app.country].filter(Boolean).join(", "), formatWhen(app.createdAt)].filter(Boolean).join(" · ")} status={app.status} />
                  {!!(app.callPhone || app.whatsappNumber) && <Field label={ph("Phone")} value={app.callPhone || app.whatsappNumber} />}
                  {!!vehicle && <Field label={ph("Vehicle")} value={vehicle} />}
                  {!!app.adminNote && <Text style={styles.meta}>{app.adminNote}</Text>}
                  {docs.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.record} onPress={() => setSelected(open ? null : app.id)}>
                    <Feather name="file-text" size={16} color={ui.green} />
                    <Text style={{ flex: 1, color: ui.green, fontWeight: "700" }}>{ph("Documents")} · {docs.length}</Text>
                    <Feather name={open ? "chevron-up" : "chevron-down"} size={18} color={ui.green} />
                  </Pressable>}
                  {open && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                    {docs.map(([label, uri], i) => <View key={i} style={{ width: 84, gap: 4 }}>
                      <PrivateThumb uri={uri!} size={84} />
                      <Text style={[styles.meta, { fontSize: 11, lineHeight: 14 }]} numberOfLines={2}>{ph(label)}</Text>
                    </View>)}
                  </View>}
                  {pending && <TextInput style={styles.input} value={rejectNotes[`drv-${app.id}`] ?? ""} maxLength={450}
                    onChangeText={(value) => setRejectNotes((prev) => ({ ...prev, [`drv-${app.id}`]: value }))}
                    placeholder={ph("Rejection reason")} placeholderTextColor={surface.muted} accessibilityLabel={ph("Rejection reason")} />}
                  {pending && <View style={styles.actions}>
                    <ActionChip
                      label="Approve"
                      tone="ok"
                      disabled={!isAdmin || busyId === `drv-${app.id}`}
                      onPress={() =>
                        void runAction(`drv-${app.id}`, `/admin/delivery/applications/${app.id}/approve`, {
                          method: "PATCH",
                          body: {},
                          confirm: ask("Approve", name),
                        })
                      }
                    />
                    <ActionChip
                      label="Reject"
                      tone="danger"
                      disabled={!isAdmin || busyId === `drv-${app.id}` || !rejectNotes[`drv-${app.id}`]?.trim()}
                      onPress={() =>
                        void runAction(`drv-${app.id}`, `/admin/delivery/applications/${app.id}/reject`, {
                          method: "PATCH",
                          body: { adminNote: rejectNotes[`drv-${app.id}`]?.trim() },
                          confirm: ask("Reject", name),
                        })
                      }
                    />
                  </View>}
                </View>
                );
              })
            : null}

          {kind === "agent-applications"
            ? visibleItems.map((app) => (
                <View key={app.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>
                    {app.name || app.businessName || app.email || `Agent #${app.id}`}
                  </Text>
                  <Text style={styles.meta}>
                    {app.status || "—"} · {app.country || "—"} · {formatWhen(app.createdAt)}
                  </Text>
                  <View style={styles.actions}>
                    <ActionChip
                      label="Approve"
                      tone="ok"
                      disabled={!isAdmin || busyId === `agt-${app.id}`}
                      onPress={() =>
                        void runAction(`agt-${app.id}`, `/admin/agents/${app.id}/approve`, {
                          method: "PATCH",
                          confirm: `Approve agent #${app.id}?`,
                        })
                      }
                    />
                    <ActionChip
                      label="Reject"
                      tone="danger"
                      disabled={!isAdmin || busyId === `agt-${app.id}`}
                      onPress={() =>
                        void runAction(`agt-${app.id}`, `/admin/agents/${app.id}/reject`, {
                          method: "PATCH",
                          body: { reason: "Rejected from native Flexa Control" },
                          confirm: `Reject agent #${app.id}?`,
                        })
                      }
                    />
                  </View>
                </View>
              ))
            : null}

          {kind === "tv" ? (
            <>
              {(isAdmin || isSuperAdmin) ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Import CMS</Text>
                  <TextInput
                    value={importQ}
                    onChangeText={setImportQ}
                    placeholder="Search Archive.org / TVMaze…"
                    placeholderTextColor="#94A3B8"
                    style={styles.input}
                    autoCapitalize="none"
                  />
                  <View style={styles.actions}>
                    <ActionChip
                      label="Archive.org"
                      tone={tvImportSource === "archive" ? "ok" : "neutral"}
                      disabled={importBusy}
                      onPress={() => setTvImportSource("archive")}
                    />
                    <ActionChip
                      label="TVMaze"
                      tone={tvImportSource === "tvmaze" ? "ok" : "neutral"}
                      disabled={importBusy}
                      onPress={() => setTvImportSource("tvmaze")}
                    />
                    <ActionChip
                      label={importBusy ? "…" : "Search"}
                      tone="ok"
                      disabled={importBusy}
                      onPress={() => void searchTvImport()}
                    />
                  </View>
                  {importNote ? <Text style={styles.meta}>{importNote}</Text> : null}
                  {importHits.map((h, i) => {
                    const title = String(h.title || h.name || h.show?.name || "Program");
                    const videoUrl =
                      h.videoUrl ||
                      h.embedUrl ||
                      (h.identifier ? `https://archive.org/embed/${h.identifier}` : null) ||
                      h.url ||
                      null;
                    const thumb =
                      h.thumbnailUrl ||
                      h.image ||
                      h.show?.image?.medium ||
                      h.show?.image?.original ||
                      null;
                    const description =
                      h.description ||
                      (typeof h.show?.summary === "string" ? h.show.summary.replace(/<[^>]+>/g, "") : null);
                    return (
                      <View key={`${h.identifier || h.id || i}-${title}`} style={{ marginTop: 8, gap: 6 }}>
                        <Text style={styles.meta}>
                          {title}
                          {h.year ? ` · ${h.year}` : ""}
                          {h._source ? ` · ${h._source}` : ""}
                        </Text>
                        <View style={styles.actions}>
                          <ActionChip
                            label="Add program"
                            tone="ok"
                            disabled={busyId === `tvimp-${i}`}
                            onPress={() =>
                              void runAction(`tvimp-${i}`, "/admin/tv/programs", {
                                method: "POST",
                                body: {
                                  title,
                                  description,
                                  type: "program",
                                  videoUrl,
                                  thumbnailUrl: thumb,
                                  durationMinutes: h.durationMinutes ?? null,
                                  isActive: true,
                                  isFeatured: false,
                                },
                              })
                            }
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
              {(isAdmin || isSuperAdmin) ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Broadcast control</Text>
                  <Text style={styles.meta}>
                    State {extra?.viewers?.state || "—"} · viewers {extra?.viewers?.viewerCount ?? "—"}
                  </Text>
                  <View style={styles.actions}>
                    <ActionChip
                      label="Play"
                      tone="ok"
                      disabled={busyId === "tv-play"}
                      onPress={() =>
                        void runAction("tv-play", "/admin/tv/broadcast/play", {
                          method: "POST",
                          body: items[0]?.id ? { programId: items[0].id } : {},
                        })
                      }
                    />
                    <ActionChip
                      label="Pause"
                      disabled={busyId === "tv-pause"}
                      onPress={() =>
                        void runAction("tv-pause", "/admin/tv/broadcast/pause", {
                          method: "POST",
                          body: {},
                        })
                      }
                    />
                    <ActionChip
                      label="Stop"
                      tone="danger"
                      disabled={busyId === "tv-stop"}
                      onPress={() =>
                        void runAction("tv-stop", "/admin/tv/broadcast/stop", {
                          method: "POST",
                          body: {},
                          confirm: "Stop live broadcast?",
                        })
                      }
                    />
                  </View>
                </View>
              ) : null}
              {(extra?.series as any[] | undefined)?.length ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Series</Text>
                  {(extra.series as any[]).slice(0, 12).map((s) => (
                    <View key={s.id} style={{ marginTop: 8, gap: 6 }}>
                      <Text style={styles.meta}>
                        #{s.id} {s.title || s.name} · {s.isActive === false ? "inactive" : "active"}
                      </Text>
                      {(isAdmin || isSuperAdmin) ? (
                        <View style={styles.actions}>
                          <ActionChip
                            label={s.isActive === false ? "Activate" : "Deactivate"}
                            tone={s.isActive === false ? "ok" : "danger"}
                            disabled={busyId === `tvs-${s.id}`}
                            onPress={() =>
                              void runAction(`tvs-${s.id}`, `/admin/tv/series/${s.id}`, {
                                method: "PUT",
                                body: { isActive: s.isActive === false },
                              })
                            }
                          />
                          <ActionChip
                            label="Delete"
                            tone="danger"
                            disabled={busyId === `tvsdel-${s.id}`}
                            onPress={() =>
                              void runAction(`tvsdel-${s.id}`, `/admin/tv/series/${s.id}`, {
                                method: "DELETE",
                                confirm: `Delete series #${s.id}?`,
                              })
                            }
                          />
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
              {visibleItems.map((p, i) => (
                <View key={p.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{p.title || p.name || `Program #${p.id}`}</Text>
                  <Text style={styles.meta}>
                    {p.type || p.category || "—"} · {p.isActive === false ? "inactive" : "active"}
                    {p.isFeatured ? " · featured" : ""} · {formatWhen(p.createdAt)}
                  </Text>
                  {(isAdmin || isSuperAdmin) && p.id ? (
                    <View style={styles.actions}>
                      <ActionChip
                        label={p.isActive === false ? "Activate" : "Deactivate"}
                        tone={p.isActive === false ? "ok" : "danger"}
                        disabled={busyId === `tv-${p.id}`}
                        onPress={() =>
                          void runAction(`tv-${p.id}`, `/admin/tv/programs/${p.id}`, {
                            method: "PUT",
                            body: { isActive: p.isActive === false },
                          })
                        }
                      />
                      <ActionChip
                        label={p.isFeatured ? "Unfeature" : "Feature"}
                        disabled={busyId === `tvf-${p.id}`}
                        onPress={() =>
                          void runAction(`tvf-${p.id}`, `/admin/tv/programs/${p.id}`, {
                            method: "PUT",
                            body: { isFeatured: !p.isFeatured },
                          })
                        }
                      />
                      <ActionChip
                        label={String(p.type || "").toLowerCase() === "live" ? "Make program" : "Go live"}
                        tone="ok"
                        disabled={busyId === `tvl-${p.id}`}
                        onPress={() =>
                          void runAction(`tvl-${p.id}`, `/admin/tv/programs/${p.id}`, {
                            method: "PUT",
                            body: {
                              type: String(p.type || "").toLowerCase() === "live" ? "program" : "live",
                              isActive: true,
                            },
                            confirm:
                              String(p.type || "").toLowerCase() === "live"
                                ? `Switch #${p.id} back to program?`
                                : `Make #${p.id} live now?`,
                          })
                        }
                      />
                      <ActionChip
                        label="Broadcast this"
                        disabled={busyId === `tvb-${p.id}`}
                        onPress={() =>
                          void runAction(`tvb-${p.id}`, "/admin/tv/broadcast/play", {
                            method: "POST",
                            body: { programId: p.id },
                          })
                        }
                      />
                      <ActionChip
                        label="Delete"
                        tone="danger"
                        disabled={busyId === `tvd-${p.id}`}
                        onPress={() =>
                          void runAction(`tvd-${p.id}`, `/admin/tv/programs/${p.id}`, {
                            method: "DELETE",
                            confirm: `Delete program #${p.id}?`,
                          })
                        }
                      />
                    </View>
                  ) : null}
                </View>
              ))}
            </>
          ) : null}

          {kind === "music" ? (
            <>
              {!enabled && <Text style={[styles.rowTitle, { color: surface.text }]}>Flexa Music is temporarily disabled.</Text>}
              {extra?.stats || extra?.storage || extra?.providers ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Music KPIs</Text>
                  <Text style={styles.meta}>
                    Impressions {extra?.stats?.total_valid_impressions ?? "—"}
                    {" · "}Pending storage {extra?.storage?.pending_count ?? extra?.storage?.pendingCount ?? "—"}
                    {" · "}Bytes {extra?.storage?.estimated_storage_bytes ?? extra?.storage?.estimatedStorageBytes ?? "—"}
                  </Text>
                  {extra?.providers?.connected ? (
                    <Text style={styles.meta}>
                      Providers:{" "}
                      {Object.entries(extra.providers.connected as Record<string, boolean>)
                        .filter(([, on]) => on)
                        .map(([k]) => k)
                        .join(", ") || "none configured"}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {enabled && (isAdmin || isSuperAdmin) ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Import CMS</Text>
                  <TextInput
                    value={importQ}
                    onChangeText={setImportQ}
                    placeholder="Search Jamendo / Pixabay…"
                    placeholderTextColor="#94A3B8"
                    style={styles.input}
                    autoCapitalize="none"
                  />
                  <View style={styles.actions}>
                    <ActionChip
                      label={importBusy ? "…" : "Jamendo"}
                      tone="ok"
                      disabled={importBusy}
                      onPress={() => void searchMusicImport("jamendo")}
                    />
                    <ActionChip
                      label={importBusy ? "…" : "Pixabay"}
                      disabled={importBusy}
                      onPress={() => void searchMusicImport("pixabay")}
                    />
                    <ActionChip
                      label="Bulk Jamendo 20"
                      disabled={busyId === "jam-bulk" || importBusy}
                      onPress={() =>
                        void runAction("jam-bulk", "/admin/music/jamendo/bulk", {
                          method: "POST",
                          body: { count: 20 },
                          confirm: "Import 20 popular Jamendo tracks?",
                        })
                      }
                    />
                  </View>
                  {importNote ? <Text style={styles.meta}>{importNote}</Text> : null}
                  {importHits.map((h, i) => {
                    const title = String(h.name || h.title || "Track");
                    const artist = String(h.artist_name || h.artist || h.user || "Unknown");
                    const audio = h.audio || h.previewURL || h.audio_url;
                    return (
                      <View key={`${h.id ?? i}-${title}`} style={{ marginTop: 8, gap: 6 }}>
                        <Text style={styles.meta}>
                          {title} · {artist}
                          {h._provider ? ` · ${h._provider}` : ""}
                        </Text>
                        <View style={styles.actions}>
                          <ActionChip
                            label="Import"
                            tone="ok"
                            disabled={!audio || busyId === `imp-${i}`}
                            onPress={() =>
                              void runAction(`imp-${i}`, "/admin/music/import", {
                                method: "POST",
                                body: {
                                  title,
                                  artist,
                                  audio_url: audio,
                                  cover_url: h.image || h.cover_url || null,
                                  duration_seconds: h.duration ? Number(h.duration) : null,
                                  license: h.license_ccurl || "creative_commons",
                                  tags: h.tags || null,
                                  source: h._provider || "import",
                                },
                              })
                            }
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
              {enabled && (isAdmin || isSuperAdmin) ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Create playlist</Text>
                  <TextInput
                    value={playlistTitle}
                    onChangeText={setPlaylistTitle}
                    placeholder="Playlist title"
                    placeholderTextColor="#94A3B8"
                    style={styles.input}
                  />
                  <View style={styles.actions}>
                    <ActionChip
                      label="Create"
                      tone="ok"
                      disabled={!playlistTitle.trim() || busyId === "pl-create"}
                      onPress={() =>
                        void runAction("pl-create", "/admin/music/playlists", {
                          method: "POST",
                          body: { title: playlistTitle.trim(), is_featured: false },
                        }).then(() => setPlaylistTitle(""))
                      }
                    />
                  </View>
                </View>
              ) : null}
              {enabled && (isAdmin || isSuperAdmin) ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Bulk queue</Text>
                  <View style={styles.actions}>
                    <ActionChip
                      label="Approve all pending"
                      tone="ok"
                      disabled={
                        busyId === "music-bulk-approve" ||
                        !items.some((t) => t.is_active === false || t.isActive === false)
                      }
                      onPress={() => {
                        const ids = items
                          .filter((t) => t.is_active === false || t.isActive === false)
                          .map((t) => t.id)
                          .filter(Boolean)
                          .slice(0, 100);
                        void runAction("music-bulk-approve", "/admin/music/bulk-action", {
                          method: "POST",
                          body: { action: "approve", ids },
                          confirm: `Approve ${ids.length} pending tracks?`,
                        });
                      }}
                    />
                  </View>
                </View>
              ) : null}
              {(extra?.playlists as any[] | undefined)?.length ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Playlists</Text>
                  {(extra.playlists as any[]).slice(0, 10).map((pl) => (
                    <View key={pl.id} style={{ marginTop: 8, gap: 6 }}>
                      <Text style={styles.meta}>
                        #{pl.id} {pl.title || pl.name} · tracks {pl.track_count ?? pl.trackCount ?? "—"}
                        {pl.is_featured || pl.isFeatured ? " · featured" : ""}
                      </Text>
                      {enabled && (isAdmin || isSuperAdmin) ? (
                        <View style={styles.actions}>
                          <ActionChip
                            label={pl.is_featured || pl.isFeatured ? "Unfeature" : "Feature"}
                            disabled={busyId === `mpl-${pl.id}`}
                            onPress={() =>
                              void runAction(`mpl-${pl.id}`, `/admin/music/playlists/${pl.id}`, {
                                method: "PUT",
                                body: { is_featured: !(pl.is_featured || pl.isFeatured) },
                              })
                            }
                          />
                          <ActionChip
                            label="Delete"
                            tone="danger"
                            disabled={busyId === `mpldel-${pl.id}`}
                            onPress={() =>
                              void runAction(`mpldel-${pl.id}`, `/admin/music/playlists/${pl.id}`, {
                                method: "DELETE",
                                confirm: `Delete playlist #${pl.id}?`,
                              })
                            }
                          />
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
              {(extra?.artists as any[] | undefined)?.length ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Artists</Text>
                  {(extra.artists as any[]).slice(0, 12).map((a, i) => {
                    const name = a.artist || a.name || a.artistName || `Artist ${i}`;
                    const verified = !!(a.is_verified || a.isVerified || a.is_artist_verified);
                    return (
                      <View key={`${name}-${i}`} style={{ marginTop: 8, gap: 6 }}>
                        <Text style={styles.meta}>
                          {name} · {verified ? "verified" : "unverified"} · tracks {a.track_count ?? a.count ?? "—"}
                        </Text>
                        {enabled && (isAdmin || isSuperAdmin) ? (
                          <View style={styles.actions}>
                            <ActionChip
                              label={verified ? "Unverify" : "Verify"}
                              tone={verified ? "danger" : "ok"}
                              disabled={busyId === `art-${i}`}
                              onPress={() =>
                                void runAction(`art-${i}`, "/admin/music/artists/verify", {
                                  method: "PUT",
                                  body: { artist: name, is_verified: !verified },
                                })
                              }
                            />
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}
              {(extra?.reports as any[] | undefined)?.length ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>Music reports</Text>
                  {(extra.reports as any[]).slice(0, 8).map((r) => (
                    <View key={r.id} style={{ marginTop: 8, gap: 6 }}>
                      <Text style={styles.meta}>
                        #{r.id} track {r.targetId} · {r.reason} · {r.status}
                      </Text>
                      <View style={styles.actions}>
                        <ActionChip
                          label="Review"
                          disabled={busyId === `mrep-${r.id}`}
                          onPress={() =>
                            void runAction(`mrep-${r.id}`, `/admin/reports/${r.id}`, {
                              method: "PATCH",
                              body: { status: "reviewing" },
                            })
                          }
                        />
                        <ActionChip
                          label="Takedown"
                          tone="danger"
                          disabled={busyId === `mtd-${r.id}`}
                          onPress={() =>
                            void runAction(`mtd-${r.id}`, `/admin/reports/${r.id}`, {
                              method: "PATCH",
                              body: { status: "taken_down" },
                              confirm: `Take down track #${r.targetId}? Artist will be notified.`,
                            })
                          }
                        />
                        <ActionChip
                          label="Resolve"
                          tone="ok"
                          disabled={busyId === `mres-${r.id}`}
                          onPress={() =>
                            void runAction(`mres-${r.id}`, `/admin/reports/${r.id}`, {
                              method: "PATCH",
                              body: { status: "resolved" },
                            })
                          }
                        />
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
              {visibleItems.map((t, i) => (
                <View key={t.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{t.title || t.name || `Track #${t.id}`}</Text>
                  <Text style={styles.meta}>
                    {t.artist || "—"} ·{" "}
                    {t.is_active === false || t.isActive === false ? "pending/inactive" : "active"}
                    {t.is_featured || t.isFeatured ? " · featured" : ""}
                    {t.copyright_status ? ` · ${t.copyright_status}` : ""}
                  </Text>
                  {enabled && (isAdmin || isSuperAdmin) ? (
                    <View style={styles.actions}>
                      {(t.is_active === false || t.isActive === false) ? (
                        <ActionChip
                          label="Approve"
                          tone="ok"
                          disabled={busyId === `map-${t.id}`}
                          onPress={() =>
                            void runAction(`map-${t.id}`, "/admin/music/bulk-action", {
                              method: "POST",
                              body: { action: "approve", ids: [t.id] },
                            })
                          }
                        />
                      ) : (
                        <ActionChip
                          label="Deactivate"
                          tone="danger"
                          disabled={busyId === `mde-${t.id}`}
                          onPress={() =>
                            void runAction(`mde-${t.id}`, "/admin/music/bulk-action", {
                              method: "POST",
                              body: { action: "reject", ids: [t.id] },
                              confirm: `Deactivate "${t.title}"?`,
                            })
                          }
                        />
                      )}
                      <ActionChip
                        label={t.is_featured || t.isFeatured ? "Unfeature" : "Feature"}
                        disabled={busyId === `mf-${t.id}`}
                        onPress={() =>
                          void runAction(`mf-${t.id}`, "/admin/music/bulk-action", {
                            method: "POST",
                            body: {
                              action: t.is_featured || t.isFeatured ? "unfeature" : "feature",
                              ids: [t.id],
                            },
                          })
                        }
                      />
                      <ActionChip
                        label="Copyright OK"
                        disabled={busyId === `mc-${t.id}`}
                        onPress={() =>
                          void runAction(`mc-${t.id}`, `/admin/music/${t.id}/copyright`, {
                            method: "PUT",
                            body: { copyright_status: "verified" },
                          })
                        }
                      />
                      <ActionChip
                        label="DMCA flag"
                        tone="danger"
                        disabled={busyId === `mcd-${t.id}`}
                        onPress={() =>
                          void runAction(`mcd-${t.id}`, `/admin/music/${t.id}/copyright`, {
                            method: "PUT",
                            body: { copyright_status: "dmca" },
                            confirm: `Flag "${t.title}" as DMCA?`,
                          })
                        }
                      />
                      <ActionChip
                        label="Free"
                        disabled={busyId === `mmf-${t.id}`}
                        onPress={() =>
                          void runAction(`mmf-${t.id}`, `/admin/music/${t.id}/monetization`, {
                            method: "PUT",
                            body: { monetization_type: "free", price_usd: 0 },
                          })
                        }
                      />
                      <ActionChip
                        label="Paid $0.99"
                        disabled={busyId === `mmp-${t.id}`}
                        onPress={() =>
                          void runAction(`mmp-${t.id}`, `/admin/music/${t.id}/monetization`, {
                            method: "PUT",
                            body: { monetization_type: "paid", price_usd: 0.99 },
                          })
                        }
                      />
                      <ActionChip
                        label="Delete"
                        tone="danger"
                        disabled={busyId === `mdel-${t.id}`}
                        onPress={() =>
                          void runAction(`mdel-${t.id}`, "/admin/music/bulk-action", {
                            method: "POST",
                            body: { action: "delete", ids: [t.id] },
                            confirm: `Permanently delete "${t.title}"?`,
                          })
                        }
                      />
                    </View>
                  ) : null}
                </View>
              ))}
            </>
          ) : null}

          {kind === "audit-logs"
            ? visibleItems.map((l, i) => (
                <View key={l.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={<Avatar name={l.actorName || l.adminName || "?"} uri={l.actorAvatar} />} title={humanize(l.actionType || l.action) || "—"}
                    meta={`${l.actorName || l.adminName || `#${l.actorId ?? l.adminId ?? "—"}`} · ${formatWhen(l.createdAt)}`} />
                  {!!(l.description || l.details) && <Text style={styles.meta} numberOfLines={3}>{String(l.description || l.details)}</Text>}
                  {!!l.targetType && <Text style={styles.meta}>{humanize(l.targetType)}{l.targetId != null ? ` #${l.targetId}` : ""}{l.targetName ? ` · ${l.targetName}` : ""}</Text>}
                </View>
              ))
            : null}

          {kind === "vip"
            ? visibleItems.map((s, i) => (
                <View key={s.id ?? s.userId ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={<Avatar name={s.userName || s.email || "?"} uri={s.avatar} size={48} />} title={s.userName || s.email || `#${s.userId}`}
                    meta={`${ph("Plan")} · ${humanize(s.plan || "VIP")}${s.amountUsd != null ? ` · ${amountText(s.amountUsd, "USD")}` : ""}`} status={s.status} />
                  {!!(s.endsAt || s.expiresAt) && <Text style={styles.meta}>{ph("Ends")} · {formatWhen(s.endsAt || s.expiresAt)}</Text>}
                  {isSuperAdmin && s.userId && ["active", "grace_period"].includes(s.status) ? (
                    <View style={styles.actions}>
                      <ActionChip
                        label="Revoke"
                        tone="danger"
                        disabled={busyId === `vip-${s.userId ?? s.id}`}
                        onPress={() =>
                          void runAction(`vip-${s.userId ?? s.id}`, "/admin/subscriptions/revoke", {
                            body: { userId: s.userId ?? s.id },
                            confirm: ask("Revoke", s.userName || s.email),
                          })
                        }
                      />
                    </View>
                  ) : null}
                </View>
              ))
            : null}

          {kind === "rates" ? (
            <>
              <View style={styles.grid}>
                {visibleItems.map((row) => <ModuleMetric key={row.id} label={row.label} value={row.value} icon="repeat" />)}
              </View>
              {isSuperAdmin ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{ph("Update HTG rate")}</Text>
                  <RatesCompose
                    busy={busyId === "rates"}
                    initialRate={extra?.rateHtgToUsd}
                    onSave={async (body) => {
                      setBusyId("rates");
                      try {
                        await apiRequest("/wallet/admin/settings", {
                          token,
                          method: "POST",
                          body,
                        });
                        Alert.alert(ph("Saved"), ph("Action completed."));
                        await load("refresh");
                      } catch (e) {
                        Alert.alert(ph("Action failed"), e instanceof Error ? e.message : ph("Try again"));
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  />
                </View>
              ) : null}
            </>
          ) : null}

          {kind === "reports"
            ? visibleItems.map((r, i) => (
                <View key={r.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={r.targetType === "user" ? <Avatar name={r.targetName || "?"} uri={r.targetImage} size={52} /> : <Thumb uri={r.targetImage} size={52} icon="flag" />}
                    title={r.targetName || `${humanize(r.targetType) || "—"} #${r.targetId ?? "—"}`}
                    meta={`#${r.id} · ${humanize(r.targetType)} · ${formatWhen(r.createdAt)}`} status={r.status} />
                  {!!r.reason && <Text style={{ color: surface.text, fontSize: 14, lineHeight: 20 }}>{r.reason}</Text>}
                  <Person name={r.reporterName} avatar={r.reporterAvatar} role={ph("Reported by")} />
                  {r.status === "pending" && <View style={styles.actions}>
                    <ActionChip
                      label="Dismiss"
                      disabled={busyId === `rep-${r.id}`}
                      onPress={() =>
                        void runAction(`rep-${r.id}`, `/admin/reports/${r.id}/decision`, {
                          body: {
                            decision: "dismiss",
                            resolution: "Dismissed from native Flexa Control",
                          },
                          confirm: ask("Dismiss", `#${r.id}`),
                        })
                      }
                    />
                    <ActionChip
                      label="Resolve"
                      tone="ok"
                      disabled={busyId === `rep-${r.id}`}
                      onPress={() =>
                        void runAction(`rep-${r.id}`, `/admin/reports/${r.id}/decision`, {
                          body: {
                            decision: "resolve",
                            resolution: "Resolved from native Flexa Control",
                          },
                          confirm: ask("Resolve", `#${r.id}`),
                        })
                      }
                    />
                  </View>}
                </View>
              ))
            : null}

          {kind === "appeals"
            ? visibleItems.map((a, i) => (
                <View key={a.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={a.targetType === "user" ? <Avatar name={a.targetName || "?"} uri={a.targetImage} size={52} /> : <Thumb uri={a.targetImage} size={52} icon="rotate-ccw" />}
                    title={a.targetName || `#${a.id}`} meta={`#${a.id} · ${humanize(a.targetType)} · ${formatWhen(a.createdAt)}`} status={a.status} />
                  {!!(a.reason || a.note) && <Text style={{ color: surface.text, fontSize: 14, lineHeight: 20 }}>{a.reason || a.note}</Text>}
                  <Person name={a.requestedByName} avatar={a.requestedByAvatar} role={ph("Requested by")} />
                  {isAdmin && (a.canDecide ?? a.status === "pending") ? (
                    <View style={styles.actions}>
                      <ActionChip
                        label="Overturn"
                        tone="ok"
                        disabled={busyId === `apl-${a.id}`}
                        onPress={() =>
                          void runAction(`apl-${a.id}`, `/admin/appeals/${a.id}/decision`, {
                            body: {
                              decision: "overturn",
                              decisionReason: "Overturned from native Flexa Control",
                            },
                            confirm: ask("Overturn", `#${a.id}`),
                          })
                        }
                      />
                      <ActionChip
                        label="Uphold"
                        tone="danger"
                        disabled={busyId === `apl-${a.id}`}
                        onPress={() =>
                          void runAction(`apl-${a.id}`, `/admin/appeals/${a.id}/decision`, {
                            body: {
                              decision: "uphold",
                              decisionReason: "Upheld from native Flexa Control",
                            },
                            confirm: ask("Uphold", `#${a.id}`),
                          })
                        }
                      />
                    </View>
                  ) : null}
                </View>
              ))
            : null}

          {kind === "flagged"
            ? visibleItems.map((u) => (
                <View key={u.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow media={<Avatar name={u.name||u.email||"?"} uri={u.avatar} size={52} />} title={u.name || u.email || `#${u.id}`} meta={[u.email, u.country].filter(Boolean).join(" · ")} onPress={() => setSelected(u.id)} />
                  {selected === u.id && <UserProfileSheet user={u} close={() => setSelected(null)} />}
                  <AccountModerationStatus user={u} />
                  <View style={styles.actions}>
                    {!u.isBanned && !u.isRestricted && <>
                      <ActionChip label="Ban" tone="danger" disabled={!!busyId || !isAdmin} onPress={() => openUserModeration(u, "ban")} />
                      <ActionChip label="Restrict" disabled={!!busyId} onPress={() => openUserModeration(u, "restrict")} />
                    </>}
                    {u.isBanned ? (
                      <ActionChip
                        label="Unban"
                        tone="ok"
                        disabled={busyId === `flg-${u.id}`}
                        onPress={() =>
                          void runAction(`flg-${u.id}`, `/admin/users/${u.id}/unban`, {
                            confirm: ask("Unban", u.name || u.email),
                          })
                        }
                      />
                    ) : null}
                    {u.isRestricted ? (
                      <ActionChip
                        label="Unrestrict"
                        disabled={busyId === `flg-${u.id}`}
                        onPress={() =>
                          void runAction(`flg-${u.id}`, `/admin/users/${u.id}/unrestrict`)
                        }
                      />
                    ) : null}
                  </View>
                </View>
              ))
            : null}

          {kind === "broadcast-email" ? (
            <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              <PreviewRow media={<TileIcon name="mail" />} title={ph("Compose email")} meta={extra?.total != null ? `${extra.total} ${ph("recipients")}` : null} />
              <BroadcastEmailCompose
                disabled={!isSuperAdmin}
                busy={busyId === "bemail"}
                onSend={async (body) => {
                  setBusyId("bemail");
                  try {
                    const res = await apiRequest<any>("/admin/broadcast-email", {
                      token,
                      method: "POST",
                      body,
                    });
                    Alert.alert(ph("Sent"), res?.mode === "test" ? ph("Action completed.") : `${res?.sent ?? "?"} / ${res?.total ?? "?"}`);
                  } catch (e) {
                    Alert.alert(ph("Action failed"), e instanceof Error ? e.message : ph("Try again"));
                  } finally {
                    setBusyId(null);
                  }
                }}
              />
            </View>
          ) : null}

          {kind === "broadcast-sms" ? (
            <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              <PreviewRow media={<TileIcon name="message-square" />} title={ph("Compose SMS")} meta={extra?.total != null ? `${extra.total} ${ph("recipients")}` : null} />
              {extra?.twilioConfigured === false && <Text style={{ color: ui.amber, fontSize: 13 }}>{ph("SMS service is not configured.")}</Text>}
              <BroadcastSmsCompose
                disabled={!isSuperAdmin || extra?.twilioConfigured === false}
                busy={busyId === "bsms"}
                onSend={async (body) => {
                  setBusyId("bsms");
                  try {
                    const res = await apiRequest<any>("/admin/broadcast-sms", {
                      token,
                      method: "POST",
                      body,
                    });
                    Alert.alert(ph("Sent"), res?.mode === "test" ? ph("Action completed.") : `${res?.sent ?? "?"}${res?.failed ? ` · ${ui.tr("failed")} ${res.failed}` : ""}`);
                  } catch (e) {
                    Alert.alert(ph("Action failed"), e instanceof Error ? e.message : ph("Try again"));
                  } finally {
                    setBusyId(null);
                  }
                }}
              />
            </View>
          ) : null}

          {kind === "system-health" ? (
            <>
              <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <PreviewRow media={<TileIcon name="activity" amber={extra?.status !== "healthy" && extra?.status !== "ok"} />} title={ph("Status")}
                  meta={extra?.generatedAt ? formatWhen(extra.generatedAt) : null} status={extra?.status || "—"} />
              </View>
              <View style={styles.grid}>
                <ModuleMetric label={ph("Online")} value={extra?.onlineUsers ?? "—"} icon="users" />
                <ModuleMetric label={ph("Connections")} value={extra?.activeSockets ?? "—"} icon="wifi" />
              </View>
              {visibleItems.map((c) => (
                <View key={c.id} style={styles.row}>
                  <Feather name={c.ok ? "check-circle" : "alert-circle"} size={22} color={c.ok ? ui.green : ui.danger} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{c.label}</Text>
                    <Text style={styles.meta}>{c.latencyMs != null ? `${c.latencyMs} ms` : c.detail === "missing" ? ph("Not configured") : c.detail || ""}</Text>
                  </View>
                  <Text style={{ color: c.ok ? ui.green : ui.danger, fontWeight: "700", fontSize: 13 }}>{ph(c.ok ? "Operational" : "Unavailable")}</Text>
                </View>
              ))}
            </>
          ) : null}

          {kind === "emergency" ? (
            <>
              <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <PreviewRow media={<TileIcon name="alert-octagon" amber />} title={ph("Confirmation phrase")} meta={ph("Type EMERGENCY to unlock these switches.")} />
                <TextInput
                  style={styles.input}
                  value={emergencyConfirm}
                  onChangeText={setEmergencyConfirm}
                  placeholder="EMERGENCY" placeholderTextColor={surface.muted}
                  autoCapitalize="characters"
                />
              </View>
              {visibleItems.map((row) => (
                <View key={row.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <View style={styles.record}>
                    <Text style={[styles.rowTitle, { flex: 1 }]}>{ph(row.label)}</Text>
                    <Text style={{ color: row.on ? ui.danger : ui.muted, fontWeight: "700" }}>{ph(row.on ? "On" : "Off")}</Text>
                  </View>
                  <View style={styles.actions}>
                    <ActionChip
                      label={row.on ? "Turn off" : "Turn on"}
                      tone={row.on ? "ok" : "danger"}
                      disabled={!isSuperAdmin || busyId === row.id || emergencyConfirm.trim().toUpperCase() !== "EMERGENCY"}
                      onPress={() =>
                        void runAction(row.id, "/admin/emergency", {
                          method: "PUT",
                          body: {
                            key: row.id,
                            value: !row.on,
                            confirm: "EMERGENCY",
                          },
                          confirm: ask(row.on ? "Turn off" : "Turn on", ph(row.label)),
                        })
                      }
                    />
                  </View>
                </View>
              ))}
            </>
          ) : null}

          {kind === "global-search" ? (
            <>
              <View style={{ gap: 8, marginBottom: 12 }}>
                <SearchField value={searchQ} onChange={setSearchQ} placeholder={ph("Name, email, phone, or ID")} submit={runSearch} />
                <ActionChip label="Search" tone="ok" disabled={searchQ.trim().length < 2 || busyId === "search"} onPress={runSearch} />
              </View>
              {busyId === "search" && <ActivityIndicator color={colors.flexaGreen} style={{ marginVertical: 12 }} />}
              {!items.length && busyId !== "search" && <Blank icon="search" message={extra?.searched ? ui.tr("none") : ph("Enter at least 2 characters.")} />}
              {visibleItems.map((h, i) => (
                <View key={`${h.bucket}-${h.id}-${i}`} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <PreviewRow title={h.title} meta={[ui.tr(h.bucket, humanize(h.bucket)), h.subtitle].filter(Boolean).join(" · ")}
                    media={h.bucket === "users" ? <Avatar name={h.title || "?"} uri={h.avatar} /> : <Thumb uri={h.thumbnail} size={48} icon={h.bucket === "orders" ? "shopping-bag" : h.bucket === "deliveries" ? "truck" : h.bucket === "reports" ? "flag" : "package"} />}
                    onPress={() => { const href = String(h.href || ""); if (href.startsWith("/admin/")) router.push(href as any); }} />
                </View>
              ))}
            </>
          ) : null}

          {kind === "mfa" ? (
            <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              <PreviewRow media={<TileIcon name="shield" amber={!extra?.enabled} />} title={ph("Two-step verification")}
                meta={ph(extra?.enabled ? "Enabled" : "Disabled")} />
              <Text style={styles.meta}>{ph("Add an extra layer of security to your staff account.")}</Text>
              {!extra?.enabled ? (
                <>
                  <View style={styles.actions}>
                    <ActionChip
                      label="Start enrollment"
                      tone="ok"
                      disabled={busyId === "mfa-enroll"}
                      onPress={() =>
                        void (async () => {
                          setBusyId("mfa-enroll");
                          try {
                            const res = await apiRequest<any>("/admin/mfa/enroll", {
                              token: token!,
                              method: "POST",
                              body: {},
                            });
                            setExtra((prev: any) => ({ ...prev, pendingSecret: res?.secret, otpauthUrl: res?.otpauthUrl }));
                          } catch (e) {
                            Alert.alert(ph("Action failed"), e instanceof Error ? e.message : ph("Try again"));
                          } finally {
                            setBusyId(null);
                          }
                        })()
                      }
                    />
                  </View>
                  {extra?.pendingSecret ? (
                    <>
                      <Text style={styles.meta}>{ph("Setup key")}</Text>
                      <Text selectable style={[styles.rowTitle, { letterSpacing: 1 }]}>{extra.pendingSecret}</Text>
                      <TextInput
                        style={styles.input}
                        value={mfaCode}
                        onChangeText={setMfaCode}
                        placeholder={ph("6-digit code")} placeholderTextColor={surface.muted}
                        keyboardType="number-pad"
                      />
                      <ActionChip
                        label="Confirm MFA"
                        tone="ok"
                        disabled={mfaCode.trim().length < 6 || busyId === "mfa-confirm"}
                        onPress={() =>
                          void runAction("mfa-confirm", "/admin/mfa/confirm", {
                            method: "POST",
                            body: { code: mfaCode.trim() },
                          })
                        }
                      />
                    </>
                  ) : null}
                </>
              ) : null}
            </View>
          ) : null}

          {kind === "finance" ? (
            <>
              <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <PreviewRow media={<TileIcon name="lock" />} title={String(extra?.pendingEscrowReleases ?? "—")} meta={ph("Pending escrow releases")} />
                <Text style={styles.meta}>{ph("Amounts are shown in their original currency.")}</Text>
              </View>
              {!items.length && !error && <Blank message={ph("Nothing here yet")} />}
              {visibleItems.map((b, i) => (
                <View key={`${b.paymentMethod}-${b.paymentStatus}-${b.currency}-${i}`} style={styles.row}>
                  <TileIcon name="credit-card" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{humanize(b.paymentMethod) || "—"}</Text>
                    <Text style={styles.meta}>{ph("Payments")} · {b.count ?? 0}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    <Text style={styles.rowTitle}>{amountText(b.amountSum ?? 0, b.currency || "USD")}</Text>
                    <Status value={b.paymentStatus || "—"} />
                  </View>
                </View>
              ))}
            </>
          ) : null}

          {kind === "delivery-live" ? (
            <>
              <View style={styles.grid}>
                <ModuleMetric label={ph("Waiting")} value={extra?.waiting ?? "—"} icon="clock" pending={Number(extra?.waiting) > 0} />
                <ModuleMetric label={ph("In progress")} value={extra?.inProgress ?? "—"} icon="truck" />
              </View>
              {!items.length && !error && <Blank icon="truck" message={ph("Nothing here yet")} />}
              {visibleItems.map((d, i) => (
                <View key={d.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  {deliverySummary(d)}
                  {deliveryReviewActions(d)}
                </View>
              ))}
            </>
          ) : null}

          {kind === "generic" ? (
            <Text style={styles.note}>
              {ph("This section is not available yet.")}
            </Text>
          ) : null}

          {!error && !partialErrors.length &&
          items.length === 0 &&
          kind !== "ai" && kind !== "analytics" &&
          kind !== "broadcast-email" &&
          kind !== "broadcast-sms" &&
          kind !== "rates" &&
          kind !== "system-health" &&
          kind !== "emergency" &&
          kind !== "global-search" &&
          kind !== "mfa" &&
          kind !== "finance" &&
          kind !== "delivery-live" &&
          kind !== "generic" &&
          !(kind === "activity" && extra) ? (
            <Blank icon={def?.icon ?? "inbox"} message={kind==="moderation"?ui.tr("none"):ph("Nothing here yet")}/>
          ) : null}
          {listKinds.has(kind) && !!items.length && !filteredItems.length && (
            <Blank icon="search" message={ui.tr("none")}/>
          )}
          {serverList && extra && pages > 1 ? (
            <View style={styles.pager}>
              <ActionChip label="Previous" disabled={page <= 1 || !!busyId} onPress={() => setPage(page - 1)} />
              <Text style={{ color: surface.text }}>{page} / {pages}</Text>
              <ActionChip label="Next" disabled={page >= pages || !!busyId} onPress={() => setPage(page + 1)} />
            </View>
          ) : null}
          {listKinds.has(kind) && filteredItems.length > pageSize ? (
            <View style={styles.pager}>
              <ActionChip label="Previous" disabled={listPage <= 1} onPress={() => setListPage((p) => Math.max(1, p - 1))} />
              <Text style={{ color: surface.text }}>{listPage} / {listPageCount}</Text>
              <ActionChip label="Next" disabled={listPage >= listPageCount} onPress={() => setListPage((p) => Math.min(listPageCount, p + 1))} />
            </View>
          ) : null}
        </ScrollView>
      )}
      {userModeration && <ControlSheet title={moderationUi[userModeration.action === "ban" ? 0 : 1]} close={() => { if (!busyId) setUserModeration(null); }}>
        <Text style={styles.rowTitle}>{userModeration.name}</Text>
        <Text style={styles.meta}>{moderationUi[2]}</Text>
        <TextInput style={[styles.input, { color: surface.text }]} accessibilityLabel="Account moderation reason" placeholder={moderationUi[3]} placeholderTextColor={surface.muted} multiline maxLength={500} value={userModerationReason} onChangeText={setUserModerationReason} editable={!busyId} />
        {userModeration.action === "restrict" && <>
          <Text style={styles.meta}>{moderationUi[4]}</Text>
          <TextInput style={[styles.input, { color: surface.text }]} accessibilityLabel="Suspension days" keyboardType="number-pad" maxLength={4} value={userModerationDays} onChangeText={setUserModerationDays} editable={!busyId} />
        </>}
        <View style={styles.actions}>
          <ActionChip label={moderationUi[5]} disabled={!!busyId} onPress={() => setUserModeration(null)} />
          <ActionChip label={moderationUi[userModeration.action === "ban" ? 6 : 7]} tone="danger" disabled={!!busyId || userModerationReason.trim().length < 10 || (userModeration.action === "restrict" && (!Number.isInteger(Number(userModerationDays)) || Number(userModerationDays) < 1 || Number(userModerationDays) > 3650))} onPress={() => void runAction(`user-moderation-${userModeration.id}`, `/admin/users/${userModeration.id}/${userModeration.action}`, { body: { reason: userModerationReason.trim(), ...(userModeration.action === "restrict" ? { durationDays: Number(userModerationDays) } : {}) } })} />
        </View>
      </ControlSheet>}
    </View>
  );
}

function AccountModerationStatus({ user }: { user: any }) {
  const { lang } = useLanguage();
  const { isDark } = useTheme();
  const surface = adminSurface(isDark);
  const words = lang === "fr" ? ["Bloqué", "Suspendu", "Signalé — à vérifier", "Aucun motif enregistré — à vérifier", "Jusqu’au"] : lang === "ht" ? ["Bloke", "Sispann", "Siyale — pou revize", "Pa gen rezon anrejistre — verifye", "Jiska"] : lang === "es" ? ["Bloqueado", "Suspendido", "Marcado — por revisar", "Sin motivo registrado — revisar", "Hasta"] : ["Blocked", "Suspended", "Flagged — review only", "No recorded reason — review required", "Until"];
  if (!user.isBanned && !user.isRestricted && !user.isFlagged && !user.flagged) return null;
  const label = words[user.isBanned ? 0 : user.isRestricted ? 1 : 2];
  const reason = user.isRestricted && !user.isBanned ? user.restrictionReason : user.flagReason;
  return <View style={{ gap: 4, padding: 10, borderRadius: 12, backgroundColor: surface.chip }}>
    <Text style={{ color: surface.text, fontWeight: "700" }}>{label}</Text>
    <Text style={{ color: surface.muted }}>{reason || words[3]}</Text>
    {user.isRestricted && user.restrictedUntil ? <Text style={{ color: surface.muted }}>{words[4]}: {formatWhen(user.restrictedUntil)}</Text> : null}
  </View>;
}

function useCompose() {
  const c = useControlUI();
  const ph = usePhrase();
  const input = [baseStyles.input, { color: c.text, backgroundColor: c.input, borderColor: c.border }];
  const confirmSend = (test: boolean, send: () => void) => {
    if (test) { send(); return; }
    Alert.alert(ph("Confirm"), ph("Send this message to all recipients?"), [
      { text: ph("Cancel"), style: "cancel" },
      { text: ph("Continue"), style: "destructive", onPress: send },
    ]);
  };
  return { c, ph, input, confirmSend };
}

function RatesCompose({
  onSave,
  busy,
  initialRate,
}: {
  onSave: (body: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  initialRate?: number | string;
}) {
  const { c, input } = useCompose();
  const [rate, setRate] = useState(String(initialRate ?? ""));
  useEffect(() => {
    if (initialRate != null) setRate(String(initialRate));
  }, [initialRate]);
  const value = Number(rate.replace(",", "."));
  return (
    <View style={{ gap: 8 }}>
      <TextInput style={input} value={rate} onChangeText={setRate} placeholder="HTG → USD (50–500)" placeholderTextColor={c.muted} keyboardType="decimal-pad" />
      <ActionChip label={busy ? "Saving…" : "Save rate"} tone="ok" disabled={busy || !rate.trim() || !Number.isFinite(value) || value < 50 || value > 500}
        onPress={() => void onSave({ rateHtgToUsd: value })} />
    </View>
  );
}

function BroadcastEmailCompose({
  onSend,
  busy,
  disabled,
}: {
  onSend: (body: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  disabled?: boolean;
}) {
  const { c, ph, input, confirmSend } = useCompose();
  const [subject, setSubject] = useState("");
  const [htmlBody, setHtmlBody] = useState("");
  const [testEmail, setTestEmail] = useState("");
  return (
    <View style={{ gap: 8 }}>
      <TextInput style={input} value={subject} onChangeText={setSubject} placeholder={ph("Subject")} placeholderTextColor={c.muted} editable={!disabled} />
      <TextInput style={[input, { minHeight: 110, textAlignVertical: "top" }]} value={htmlBody} onChangeText={setHtmlBody}
        placeholder={ph("Message")} placeholderTextColor={c.muted} multiline editable={!disabled} />
      <TextInput style={input} value={testEmail} onChangeText={setTestEmail} placeholder={ph("Test email (optional)")} placeholderTextColor={c.muted}
        autoCapitalize="none" keyboardType="email-address" editable={!disabled} />
      <ActionChip
        label={busy ? "Sending…" : testEmail.trim() ? "Send test email" : "Broadcast to all"}
        tone="ok"
        disabled={disabled || busy || !subject.trim() || !htmlBody.trim()}
        onPress={() => confirmSend(!!testEmail.trim(), () => void onSend({
          subject: subject.trim(),
          htmlBody: htmlBody.trim(),
          ...(testEmail.trim() ? { testEmail: testEmail.trim() } : {}),
        }))}
      />
    </View>
  );
}

function BroadcastSmsCompose({
  onSend,
  busy,
  disabled,
}: {
  onSend: (body: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  disabled?: boolean;
}) {
  const { c, ph, input, confirmSend } = useCompose();
  const [message, setMessage] = useState("");
  const [testPhone, setTestPhone] = useState("");
  return (
    <View style={{ gap: 8 }}>
      <TextInput style={[input, { minHeight: 90, textAlignVertical: "top" }]} value={message} onChangeText={setMessage}
        placeholder={ph("Message")} placeholderTextColor={c.muted} multiline maxLength={1600} editable={!disabled} />
      <TextInput style={input} value={testPhone} onChangeText={setTestPhone} placeholder={ph("Test phone (optional)")} placeholderTextColor={c.muted}
        keyboardType="phone-pad" editable={!disabled} />
      <ActionChip
        label={busy ? "Sending…" : testPhone.trim() ? "Send test SMS" : "Broadcast SMS"}
        tone="ok"
        disabled={disabled || busy || !message.trim()}
        onPress={() => confirmSend(!!testPhone.trim(), () => void onSend({
          message: message.trim(),
          ...(testPhone.trim() ? { testPhone: testPhone.trim() } : {}),
        }))}
      />
    </View>
  );
}

const baseStyles = StyleSheet.create({
  root: { flex: 1 },
  record: { flexDirection:"row",gap:12,alignItems:"center" },
  head: { width: "100%", maxWidth: 820, alignSelf: "center", paddingHorizontal: 16, paddingVertical: 12 },
  content: { width: "100%", maxWidth: 820, alignSelf: "center", paddingHorizontal: 16, paddingBottom: 40 },
  pager: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "space-between", alignItems: "center", marginVertical: 12 },
  title: { fontSize: 20, fontWeight: "800", color: "#0F172A" },
  scope: { color: "#64748B", fontSize: 12, marginTop: 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  banner: { backgroundColor: "#FEF2F2", padding: 12, borderRadius: 12, marginBottom: 10, gap: 8 },
  bannerText: { color: "#B91C1C" },
  retry: { color: colors.flexaGreen, fontWeight: "700", marginTop: 4 },
  note: { color: "#64748B", marginBottom: 10, fontSize: 12 },
  sectionHeading: {
    marginTop: 8,
    marginBottom: 8,
    fontSize: 18,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: 0.2,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 10 },
  stat: {
    width: "47%",
    backgroundColor: "#fff",
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
  },
  statLabel: { color: "#536071", fontSize: 13, fontWeight: "600" },
  statValue: { marginTop: 4, fontSize: 20, fontWeight: "800", color: "#0F172A" },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  people: { borderRadius: 12, padding: 10, gap: 4 },
  unread: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: "#096841", alignItems: "center", justifyContent: "center" },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 12,
    gap: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 10,
  },
  rowTitle: { fontSize: 16, lineHeight: 22, flexShrink: 1, fontWeight: "700", color: "#0F172A" },
  meta: { color: "#64748B", fontSize: 13, lineHeight: 19, marginTop: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  chip: { minHeight: 44, minWidth: 44, maxWidth: "100%", justifyContent: "center", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 11 },
  chipText: { textAlign: "center", fontSize: 13, fontWeight: "700" },
  input: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 46,
    fontSize: 16,
    paddingVertical: 10,
    backgroundColor: "#fff",
    color: "#0F172A",
  },
  empty: { color: "#475569", marginTop: 12, fontSize: 14, lineHeight: 20 },
});
