import {AdminHandoffs} from "@/components/Handoff";
import { CatalogReviewButton } from "@/components/admin/CatalogReview";
import { ListingDecisions } from "@/components/admin/ListingDecisions";
import { moderationSummary, visibleListingIds } from "@/lib/adminModeration";
import { useMusicEnabled } from "@/lib/musicFeature";
/**
 * Shared Flexa Control module list with real /api/admin/* reads & writes.
 */
import { Feather } from "@expo/vector-icons";
import { useRouter, useLocalSearchParams } from "expo-router";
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
import { Avatar, ListingRecord, MoneyRecord, Status } from "./ControlRecords";
import { amountText } from "@/lib/controlDesign";
import { useAdminDialogs } from "./AdminDialogs";
import { DriverApplicationDetails } from "./DriverApplicationDetails";
import { applicantName, applicationCanBeDecided, boostCanBeDecided, boostStatus, canBeDecided, subscriptionRow } from "@/lib/adminRows";
import { useScreenText } from "@/hooks/useScreenText";
import { MORE_MODULES, adminPathAllowed } from "@/lib/adminModules";
import {
  AdminPromoVideoPlayer,
  AdminPromoVideoThumbRow,
} from "@/components/admin/AdminPromoVideoPlayer";

function Input({ style, ...props }: React.ComponentProps<typeof TextInput>) {
  const c = useControlUI();
  return <TextInput placeholderTextColor={c.muted} {...props}
    style={[style, { color: c.text, backgroundColor: c.input, borderColor: c.border }]} />;
}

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
  const tr = useScreenText();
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
      <Text style={[baseStyles.chipText,wide&&{fontSize:16,flexShrink:1}, { color: fg }]}>{tr(label)}</Text>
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
  emptyHint,
}: {
  kind: ModuleKind;
  slug?:string;
  title: string;
  emptyHint?: string;
}) {
  const ui=useControlUI();
  const tr = useScreenText();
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
  const forceCopy = forceReviewCopy(lang);
  const { reviewId: rawReviewId } = useLocalSearchParams<{reviewId?: string}>();
  const reviewId = typeof rawReviewId === "string" && /^[1-9][0-9]*$/.test(rawReviewId) ? rawReviewId : "";
  const [forceNotes, setForceNotes] = useState<Record<number,string>>({});
  const moderationUi = lang === "fr" ? ["Bloquer le compte", "Suspendre le compte", "Expliquez clairement le motif (10–500 caractères).", "Motif obligatoire", "Durée en jours (1–3650)", "Annuler", "Confirmer le blocage", "Confirmer la suspension"] : lang === "ht" ? ["Bloke kont", "Sispann kont", "Eksplike rezon an klè (10–500 karaktè).", "Rezon obligatwa", "Kantite jou (1–3650)", "Anile", "Konfime blokaj", "Konfime sispansyon"] : lang === "es" ? ["Bloquear cuenta", "Suspender cuenta", "Explique claramente el motivo (10–500 caracteres).", "Motivo obligatorio", "Duración en días (1–3650)", "Cancelar", "Confirmar bloqueo", "Confirmar suspensión"] : ["Block account", "Suspend account", "Enter a clear reason (10–500 characters).", "Reason required", "Duration in days (1–3650)", "Cancel", "Confirm block", "Confirm suspension"];
  const { role, can, isAdmin, isModerator, isSuperAdmin, effectiveCountry, me, period, setPeriod } = useAdminControl();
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
  function openUserModeration(u: any, action: "ban" | "restrict") {
    setUserModerationReason("");
    setUserModerationDays("7");
    setUserModeration({ id: u.id, name: u.name || u.email, action });
  }
  const { confirm, askReason, closeReason, reasonSheet } = useAdminDialogs(!!busyId);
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
  const [activityId, setActivityId] = useState<number | null>(null);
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
            extraData = res.providerStatus;
            break;
          }
          case "activity": {
            if (activityId != null) {
              const res = await apiRequest<any>(`/admin/users/${activityId}/activity`, { token });
              next = (res.loginLogs ?? []).map((row: any) => ({ ...row, login: true }));
              extraData = { listings: res.listings?.length, purchases: res.purchases?.length, sales: res.sales?.length };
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
            const res = await apiRequest<any>("/admin/stats", { token });
            extraData = res;
            next = [
              { id: "boosted", label: tr("BOOSTED"), value: res?.boostedListings ?? 0, icon: "zap" },
              { id: "featured", label: tr("FEATURED"), value: res?.featuredListings ?? 0, icon: "star" },
              { id: "reports", label: tr("PENDING REPORTS"), value: res?.pendingReports ?? 0, icon: "flag" },
              { id: "flagged", label: tr("FLAGGED USERS"), value: res?.flaggedUsers ?? 0, icon: "alert-circle" },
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
            const rows = await apiRequest<any>(join(`/admin/orders-overview?limit=50&offset=${(page-1)*50}`), {token});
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
            if (res?.trafficRestricted) setNote(tr("Traffic statistics are not available for this area."));
            next = res?.series ?? [];
            break;
          }
          case "deliveries": {
            const res = await apiRequest<any>(join(`/admin/delivery/list?limit=50${reviewId ? "&reviewId="+reviewId : ""}`), { token }).catch(
              () =>
                apiRequest<any>(join(`/admin/deliveries?limit=50${reviewId ? "&reviewId="+reviewId : ""}`), { token }).catch(() => null),
            );
            if (!res) {
              throw new Error(tr("Could not load. Try again."));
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
              tr("{0} programs · {1} active · {2} series", next.length, active, (extraData.series as any[]).length) +
                (viewers?.viewerCount != null ? ` · ${tr("{0} viewers", viewers.viewerCount)}` : ""),
            );
            break;
          }
          case "music": {
            if (!enabled) {
              next = [];
              extraData = null;
              setNote(tr("Flexa Music is temporarily disabled."));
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
              setNote(
                tr("{0} tracks · {1} pending · {2} open reports", next.length, pending, openReports),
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
            next = (Array.isArray(res) ? res : res.subscriptions ?? res.items ?? []).map(subscriptionRow);
            break;
          }
          case "rates": {
            const res = await apiRequest<any>("/wallet/admin/settings", { token });
            extraData = res;
            // Store binary: show FX display rates only — no MonCash / cashout / wallet bonus ops.
            next = [
              { id: "htg", label: tr("HTG → USD"), value: res?.rateHtgToUsd ?? "—" },
              { id: "dop", label: tr("DOP → USD"), value: res?.rateDopToUsd ?? "—" },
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
            const res = await apiRequest<any>("/support/threads?all=1", { token }).catch(() =>
              apiRequest<any>("/admin/chat/admins", { token }),
            );
            next = Array.isArray(res) ? res : res.threads ?? res.items ?? [];
            break;
          }
          case "broadcast-email": {
            const res = await apiRequest<any>("/admin/broadcast-recipients", { token }).catch(() => null);
            extraData = { canCompose: true, total: res?.total, recipients: res?.users?.length };
            next = [];
            setNote(
              res?.total != null
                ? tr("{0} recipients", res.total)
                : tr("Write to all users."),
            );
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
            setNote(
              res?.total != null
                ? tr("{0} recipients", res.total) + (res.twilioConfigured ? "" : ` · ${tr("SMS service is not configured")}`)
                : tr("Write to all users."),
            );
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
              name: s.name || s.sellerName || (s.sellerId != null ? `${tr("Seller")} #${s.sellerId}` : null),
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
              name: w.name || w.title || `${tr("Depot")} #${w.id}`,
              status: w.verificationStatus || w.status || "pending",
              country: w.country || null,
              city: w.city || null,
              sellerName: w.sellerName || (w.sellerId != null ? `${tr("Seller")} #${w.sellerId}` : null),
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
                label: tr("PRODUCTS"),
                value: overview?.products?.total ?? overview?.productCount ?? "—",
              },
              {
                id: "sellers",
                label: tr("SELLERS"),
                value: overview?.sellers ?? (sellersRes ? sellers.length : "—"),
              },
              {
                id: "depots",
                label: tr("DEPOTS"),
                value: overview?.warehouses?.total ?? "—",
              },
              {
                id: "pending-depots",
                label: tr("PENDING DEPOTS"),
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
                label: tr("BUSINESSES"),
                value: overview?.businesses?.total ?? (bizRes ? businesses.length : "—"),
              },
              {
                id: "pending",
                label: tr("PENDING"),
                value: overview?.businesses?.submitted ?? (bizRes ? businesses.filter((b: any) => ["submitted","under_review"].includes(b.status)).length : "—"),
              },
              { id: "services", label: tr("SERVICES"), value: services ? services.services?.length ?? 0 : "—" },
              { id: "appointments", label: tr("APPOINTMENTS"), value: appointments ? appointments.appointments?.length ?? 0 : "—" },
              { id: "identity", label: tr("IDV QUEUE"), value: identity ? identityRows.length : "—" },
              { id: "reports", label: tr("REPORTS"), value: reports ? reportRows.length : "—" },
              { id: "categories", label: tr("CATEGORIES"), value: categories ? categoryRows.length : "—" },
              {
                id: "countries",
                label: tr("COUNTRIES ON"),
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
                label: tr("PROVIDERS"),
                value: overview?.businesses?.total ?? (bizRes ? businesses.length : "—"),
              },
              {
                id: "pending",
                label: tr("PENDING"),
                value: overview?.businesses?.submitted ?? (bizRes ? businesses.filter((b: any) => ["pending","submitted","under_review"].includes(b.status)).length : "—"),
              },
              {
                id: "live",
                label: tr("LIVE JOBS"),
                value: live ? (live.bookings ?? []).length : "—",
              },
              {
                id: "alerts",
                label: tr("SAFETY ALERTS"),
                value: live ? (live.alerts ?? []).length : "—",
              },
              { id: "reports", label: tr("REPORTS"), value: reports ? reportRows.length : "—" },
              { id: "categories", label: tr("CATEGORIES"), value: categories ? categoryRows.length : "—" },
              {
                id: "countries",
                label: tr("COUNTRIES ON"),
                value: countries ? countryRows.length : "—",
              },
              ...(isSuperAdmin ? [
                { id: "local", label: tr("LOCAL SERVICES"), value: offerings ? extraData.local.length : "—" },
                { id: "digital", label: tr("DIGITAL SERVICES"), value: offerings ? extraData.digital.length : "—" },
                { id: "bookings", label: tr("BOOKINGS"), value: bookings ? extraData.bookings.length : "—" },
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
                id: "idv-pending",
                label: tr("IDENTITY PENDING"),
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
              { id: "stores", label: tr("STORES"), value: metrics?.stores?.total ?? (res ? stores.length : "—") },
              { id: "pending", label: tr("PENDING"), value: metrics?.stores?.submitted ?? (res ? stores.filter((r:any)=>["submitted","under_review"].includes(r.status)).length : "—") },
              { id: "catalog", label: tr("CATALOG"), value: metrics?.catalog?.total ?? (catalog ? catalogRows.length : "—") },
              ...(isSuperAdmin && !effectiveCountry ? [
                { id: "reports", label: tr("REPORTS QUEUE"), value: reports?.reports?.length ?? "—" },
                { id: "audit", label: tr("AUDIT LOGS"), value: audit?.logs?.length ?? "—" },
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
              setNote(tr("Super Admin only"));
              next = [];
              break;
            }
            const res = await apiRequest<any>("/admin/emergency", { token });
            extraData = res?.flags ?? res;
            next = [
              { id: "emergency_freeze_boosts", label: tr("Freeze boosts"), on: !!res?.flags?.freezeBoosts },
              { id: "emergency_freeze_payouts", label: tr("Freeze payouts"), on: !!res?.flags?.freezePayouts },
              { id: "emergency_freeze_new_listings", label: tr("Freeze new listings"), on: !!res?.flags?.freezeNewListings },
              { id: "emergency_freeze_logins", label: tr("Freeze logins"), on: !!res?.flags?.freezeLogins },
            ];
            break;
          }
          case "global-search": {
            next = [];
            setNote(tr("Enter at least 2 characters and tap Search."));
            break;
          }
          case "mfa": {
            const res = await apiRequest<any>("/admin/mfa/status", { token });
            extraData = res;
            next = [{
              id: "status",
              label: res?.enabled ? tr("MFA enabled") : res?.enrolled ? tr("MFA enrolled, not enabled") : tr("MFA not enrolled"),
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
            const res = await apiRequest<any>("/admin/delivery/live?limit=50", { token });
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
        setError(e instanceof Error ? e.message : tr("Failed to load"));
        setItems([]);
      } finally {
        if (version !== revision.current) return;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, tr, kind, filter, countryQs, effectiveCountry, isSuperAdmin, period, page, activityId, enabled, reviewId],
  );

  useEffect(() => {
    void load();
    const timer = kind === "deliveries" || kind === "delivery-live" ? setInterval(() => void load("poll"), 15000) : undefined;
    return () => { if(timer) clearInterval(timer); revision.current++; };
  }, [load, kind]);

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
    const q = listQuery.trim().toLowerCase();
    const matches=kind==="listings"&&filter!=="all"?items.filter(row=>row.moderationStatus===filter):
      (kind==="boosts"||kind==="promo-videos")&&filter!=="all"?items.filter(row=>boostStatus(row)===filter):items;
    if(!q)return matches;
    return matches.filter((row) => JSON.stringify(row).toLowerCase().includes(q));
  }, [items, kind, filter, listKinds, listQuery]);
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
      opts: { method?: string; body?: Record<string, unknown>; confirm?: string; reasonKey?: string } = {},
    ) => {
      if (!token) return;
      const go = async (body = opts.body) => {
        if (actionPending.current) return;
        actionPending.current = true;
        setBusyId(key);
        try {
          const result = await apiRequest(path, {
            token,
            method: opts.method || "POST",
            body,
          });
          setSelected(null);
          closeReason();
          if (key.startsWith("user-moderation-")) setUserModeration(null);
          if (key.startsWith("payment-")) {
            setReview(null);
            setCode("");
          }
          await load("refresh");
          if (key === "bulk-mod") {
            const summary = moderationSummary(result, (body as { ids: number[] }).ids.length);
            Alert.alert(summary.title, summary.message);
          } else {
            Alert.alert(tr("Saved"), tr("Action completed."));
          }
        } catch (e) {
          Alert.alert(tr("Action failed"), e instanceof Error ? e.message : tr("Try again"));
        } finally {
          actionPending.current = false;
          setBusyId(null);
        }
      };
      if (opts.reasonKey) {
        const key = opts.reasonKey;
        const open = () => askReason(opts.confirm ?? tr("Reason"), (text) => void go({ ...opts.body, [key]: text }));
        // iOS cannot present a second modal while the record sheet is open or closing.
        if (selected == null) open();
        else {
          setSelected(null);
          setTimeout(open, 500);
        }
      } else if (opts.confirm) {
        confirm(opts.confirm, () => void go());
      } else {
        await go();
      }
    },
    [token, load, tr, confirm, askReason, closeReason, selected],
  );

  function deliveryReviewActions(d: any) {
    const eligible = ["picked_up","on_the_way","arrived","buyer_absent"].includes(d.status);
    const review = d.forceReview;
    return <>
      {(d.pickupPhotoUrl || d.dropoffPhotoUrl) && <View style={{ flexDirection:"row", gap:8, flexWrap:"wrap" }}>
        {[d.pickupPhotoUrl,d.dropoffPhotoUrl].map((uri: string | null, i: number) => uri ?
          <Image key={i} source={{uri}} accessibilityLabel={tr(i === 0 ? "Pickup proof" : "Delivery proof")} resizeMode="contain"
            style={{width:140,height:140,borderRadius:8,backgroundColor:surface.input}} /> : null)}
      </View>}
      {review && <View style={{gap:4,paddingVertical:8}}>
        <Text style={styles.rowTitle}>{review.status === "requested" ? forceCopy[2] : review.status === "processing" ? forceCopy[3] : review.status === "closed" ? forceCopy[8] : forceCopy[4]}</Text>
        {review.requestedBy ? <Text style={styles.meta}>{forceCopy[5]}: {review.requestedBy} · {formatWhen(review.requestedAt)}</Text> : null}
        {review.reason ? <Text style={[styles.meta,{color:surface.text}]}>{review.reason}</Text> : null}
        {review.claimedBy ? <Text style={styles.meta}>{forceCopy[6]}: {review.claimedBy} · {formatWhen(review.claimedAt)}</Text> : null}
      </View>}
      {isAdmin && eligible && !review && <View style={{gap:8}}>
        <Input style={styles.input} value={forceNotes[d.id] || ""} onChangeText={value => setForceNotes(notes => ({...notes,[d.id]:value}))}
          placeholder={forceCopy[1]} placeholderTextColor={surface.muted} maxLength={600} multiline accessibilityLabel={forceCopy[1]}/>
        <ActionChip label={forceCopy[0]} tone="ok" disabled={(forceNotes[d.id] || "").trim().length < 5 || busyId === `del-${d.id}`}
          onPress={() => void runAction(`del-${d.id}`, `/admin/deliveries/${d.id}/force-review`, {body:{reason:(forceNotes[d.id] || "").trim()}})} />
      </View>}
      {isSuperAdmin && <View style={styles.actions}>
        {eligible && review?.status === "requested" && <ActionChip label={forceCopy[7]} tone="ok" disabled={busyId === `del-${d.id}`}
          onPress={() => void runAction(`del-${d.id}`, `/admin/deliveries/${d.id}/force-complete`, {method:"POST",body:{},confirm:`${forceCopy[7]} #${d.id}?`})}/>}
        {["waiting","driver_assigned"].includes(d.status) && <ActionChip label={lang==="ht"?tr("Anile"):lang==="fr"?"Annuler":lang==="es"?"Cancelar":tr("Cancel")} tone="danger" disabled={busyId === `del-${d.id}`}
          onPress={() => void runAction(`del-${d.id}`, `/admin/deliveries/${d.id}/cancel`, {method:"POST",reasonKey:"reason",confirm:tr("Cancel delivery #{0} and refund the buyer?", d.id)})}/>}
      </View>}
    </>;
  }

  const searchMusicImport = useCallback(
    async (provider: "jamendo" | "pixabay") => {
      if (!token || !importQ.trim()) {
        Alert.alert(tr("Search"), tr("Enter a query first"));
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
        setImportNote(res?.note || tr("{0} results", hits.length));
      } catch (e) {
        setImportHits([]);
        Alert.alert(tr("Import search failed"), e instanceof Error ? e.message : tr("Try again"));
      } finally {
        setImportBusy(false);
      }
    },
    [token, importQ],
  );

  const searchTvImport = useCallback(async () => {
    if (!token || !importQ.trim()) {
      Alert.alert(tr("Search"), tr("Enter a query first"));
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
      setImportNote(tr("{0} results", hits.length));
    } catch (e) {
      setImportHits([]);
      Alert.alert(tr("TV import search failed"), e instanceof Error ? e.message : tr("Try again"));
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
            {tr("Wallet, card, cash-agent, and loan operations are restricted from this mobile console.")}
          </Text>
          <Pressable
            testID="admin-action-store-blocked-back"
            style={styles.chip}
            onPress={() => router.replace("/admin" as any)}
          >
            <Text style={styles.chipText}>{tr("Back to Command Center")}</Text>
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
        <View style={{ paddingHorizontal: 14 }}><CatalogReviewButton module={kind === "restaurants" ? "restaurant" : kind} country={effectiveCountry} /></View>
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
                <Text style={styles.retry}>{tr("Retry")}</Text>
              </Pressable>
            </View>
          ) : null}
          {partialErrors.length > 0 && <View style={styles.banner}>
            <Text style={styles.bannerText}>{tr("Some information could not be loaded.")}</Text>
            <ActionChip label={tr("Retry")} onPress={() => void load()} />
          </View>}
          {note ? <Text style={styles.note}>{note}</Text> : null}
          {listKinds.has(kind) ? (
            <View style={{ gap: 8, marginBottom: 10 }}>
              <SearchField value={listQuery} onChange={value=>{setListQuery(value);setListPage(1);}}
                placeholder={ui.tr(kind==="listings"?"findListing":serverList||amounts?"findPage":"find")}/>
              {["listings","boosts","promo-videos"].includes(kind) && <View style={styles.grid}>
                {["all",...Array.from(new Set(items.map(row=>String(kind==="listings"?row.moderationStatus:boostStatus(row))).filter(Boolean))).slice(0,5)].map(status=><ModuleMetric key={status}
                  label={ui.tr(status,status.replace(/_/g," "))}
                  value={status==="all"?items.length:items.filter(row=>String(kind==="listings"?row.moderationStatus:boostStatus(row))===status).length}
                  onPress={()=>{setFilter(status);setListPage(1);setSelected(null);}}/> )}
              </View>}
              {kind==="listings"&&<Segments choices={["all","pending","approved","rejected"]} value={filter} change={changeFilter}/>}
              {kind==="moderation"&&<Segments choices={["pending","approved","rejected"]} value={filter} change={changeFilter}/>}
              {kind==="payments"&&<Segments choices={["all","pending","completed","refunded"]} value={filter} change={changeFilter}/>}
              <Text style={styles.meta}>
                {filteredItems.length} · {ui.tr(moduleKey,title)}
                {serverList && extra ? ` · ${tr("{0} in total", extra.total)}` : null}
                {filteredItems.length > pageSize ? ` · ${ui.tr("page")} ${listPage} / ${listPageCount}` : ""}
              </Text>
            </View>
          ) : null}

          {kind === "analytics" && <View style={{marginBottom:14}}>
            <Segments filled choices={["today","7d","30d","year"] as const} value={period} change={setPeriod}/>
          </View>}
          {kind === "analytics" && extra?.summary ? (
            <View style={styles.grid}>
              {Object.entries(extra.summary)
                .map(([k, v]) => (
                  <View key={k} style={styles.stat}>
                    <Text style={styles.statLabel}>{tr(k.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/^./,x=>x.toUpperCase()))}</Text>
                    <Text style={styles.statValue}>{String(v)}</Text>
                  </View>
                ))}
            </View>
          ) : null}

          {kind === "operations"
            ? visibleItems.map((it) => (
                <View key={it.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={styles.statLabel}>{tr(it.label)}</Text>
                  <Text style={styles.statValue}>{String(it.value)}</Text>
                </View>
              ))
            : null}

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
                        <ModuleMetric key={it.id} label={it.label} value={it.value} testID={`admin-wholesale-stat-${it.id}`}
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
                      <TileIcon name={path==="products"?"package":path==="sellers"?"users":"grid"}/><Text style={[styles.rowTitle,{flex:1}]}>{t(({products:"wholesale_titleAdminProducts",sellers:"wholesale_titleAdminSellers",warehouses:"wholesale_titleAdminDepots",categories:"wholesale_titleAdminCategories",countries:"wholesale_titleAdminCountries",reports:"wholesale_titleAdminReports",flags:"wholesale_titleAdminFlags",chats:"wholesale_titleAdminChats"} as Record<string,string>)[path]) || path}</Text><Feather name="chevron-right" size={18} color={ui.muted}/>
                    </Pressable>)}
                    <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                      <Text style={[styles.rowTitle, { color: surface.text }]}>{t("wholesale_subtitleAdminReports")}</Text>
                      <Text style={styles.meta}>
                        {t("wholesale_openReports")} · {extra?.reports?.overview?.openReports ?? "—"}{"  "}
                        {t("wholesale_openDisputes")} · {extra?.reports?.overview?.openDisputes ?? "—"}
                      </Text>
                      <ActionChip label={t("wholesale_titleAdminReports")} onPress={() => router.push("/wholesale/admin/reports")} />
                    </View>
                    <Text style={styles.sectionHeading}>{tr("Pending depots")}</Text>
                    {depots.length === 0 ? (
                      <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]} testID="admin-wholesale-depots-empty">
                        <Text style={styles.meta}>
                          {tr("No depot to verify.")}
                        </Text>
                      </View>
                    ) : (
                      depots.map((w) => (
                        <View key={`depot-${w.id}`} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]} testID={`admin-wholesale-depot-${w.id}`}>
                          <Text style={[styles.rowTitle, { color: surface.text }]}>{w.name}</Text>
                          <Text style={styles.meta}>
                            {w.sellerName || "—"} · {[w.city, w.country].filter(Boolean).join(", ") || "—"} · {ui.tr(w.status, w.status)}
                          </Text>
                          {w.address ? <Text style={styles.meta}>{w.address}</Text> : null}
                          <View style={styles.actions}>
                            <ActionChip
                              label={tr("Verify")}
                              tone="ok"
                              disabled={!isAdmin || busyId === `wh-verify-${w.id}`}
                              onPress={() =>
                                void runAction(`wh-verify-${w.id}`, `/wholesale/warehouses/${w.id}`, {
                                  method: "PATCH",
                                  body: { verificationStatus: "verified" },
                                  confirm: tr("Verify depot {0}?", w.name),
                                })
                              }
                            />
                            <ActionChip
                              label={tr("Reject")}
                              tone="danger"
                              disabled={!isAdmin || busyId === `wh-reject-${w.id}`}
                              onPress={() =>
                                void runAction(`wh-reject-${w.id}`, `/wholesale/warehouses/${w.id}`, {
                                  method: "PATCH",
                                  body: { verificationStatus: "rejected" },
                                  reasonKey: "rejectionReason",
                                  confirm: tr("Reject depot {0}?", w.name),
                                })
                              }
                            />
                          </View>
                        </View>
                      ))
                    )}

                    <Text style={styles.sectionHeading}>{tr("Sellers")}</Text>
                    {sellers.length === 0 ? (
                      <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]} testID="admin-wholesale-sellers-empty">
                        <Text style={styles.meta}>
                          {tr("No wholesale seller yet.")}
                        </Text>
                      </View>
                    ) : (
                      sellers.map((s) => (
                        <View
                          key={`seller-${s.id ?? s.sellerId}`}
                          style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}
                          testID={`admin-wholesale-seller-${s.id ?? s.sellerId}`}
                        >
                          <Text style={[styles.rowTitle, { color: surface.text }]}>
                            {s.name || s.sellerName || `${tr("Seller")} #${s.sellerId ?? s.id}`}
                          </Text>
                          <Text style={styles.meta}>
                            {tr("{0} depots", s.warehouses ?? 0)} · #{s.sellerId ?? s.id ?? "—"}
                          </Text>
                          <Status value={Number(s.verified) > 0 || s.status === "verified" ? "verified" : "unverified"}/>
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
              <View style={styles.grid}>{metrics.map(it=><ModuleMetric key={it.id} label={it.label} value={it.value}
                pending={it.id==="pending" || it.id==="alerts"} icon={it.id==="pending"?"clock":it.id==="reports"?"flag":it.id==="catalog"?"package":"grid"}
                onPress={it.value !== "—" ? ()=>{setModuleSection(it.id);setListQuery("");} : undefined}/>)}</View>
              {!!moduleSection && <Pressable accessibilityRole="button" style={styles.row} onPress={()=>{setModuleSection(null);setListQuery("");}}>
                <Feather name="arrow-left" size={18} color={ui.green}/><Text style={styles.rowTitle}>{ui.tr("all")}</Text><Text style={styles.meta}>{metrics.find(it=>it.id===moduleSection)?.label}</Text>
              </Pressable>}
              <SearchField value={listQuery} onChange={setListQuery} placeholder={ui.tr("find")}/>
              {!hasBusinesses && (Array.isArray(details) ? details.filter((row:any)=>!listQuery||[row.id,row.name,row.title,row.businessName,row.serviceName,row.country,row.status,row.reason,row.type,row.canonicalName].filter(Boolean).join(" ").toLowerCase().includes(listQuery.toLowerCase())).map((row:any,i:number)=>
                <View key={String(row.id??i)} style={styles.row}><TileIcon name="file-text"/><View style={{flex:1,minWidth:0}}>
                  <Text style={styles.rowTitle}>{row.name||row.businessName||row.serviceName||row.bookingRef||row.title||row.canonicalName||row.label||row.reason||row.type||`#${row.id??i+1}`}</Text>
                  <Text style={styles.meta}>{[row.country||row.countryCode,row.city,row.status||row.verificationStatus,row.createdAt?formatWhen(row.createdAt):null].filter(Boolean).join(" · ")}</Text>
                </View></View>) : <Text style={styles.empty}>{ui.tr("unavailable","Unavailable")}</Text>)}
            </>;
          })()}

          {kind === "beauty" || kind === "services" || kind === "autoparts" || kind === "restaurants"
            ? items.filter(it=>kind==="restaurants" || (!(it.label!=null && it.value!=null && !it.name && !it.businessName && !it.email)
              && (!moduleSection || ["businesses","providers","stores","pending"].includes(moduleSection))
              && (moduleSection!=="pending" || ["pending","submitted","under_review","pending_review"].includes(String(it.status||it.applicationStatus||it.reviewStatus||"")))
              && (!listQuery || JSON.stringify(it).toLowerCase().includes(listQuery.toLowerCase()))))
              .map((it, i) => {
                if (kind === "restaurants" && it.label != null && it.value != null && !it.name && !it.businessName && !it.email) {
                  return <ModuleMetric key={it.id??i} label={it.label} value={it.value}/>;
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
                        ? it.id === "idv-pending"
                          ? null
                          : `/admin/restaurants/${it.id}/application`
                        : kind === "autoparts"
                          ? `/autoparts/admin/stores/${it.id}/review`
                          : null;
                return (
                  <View key={it.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                    <View style={styles.record}><TileIcon name={def?.icon??"shopping-bag"}/>
                      <View style={{flex:1}}><Text style={styles.rowTitle}>{title}</Text><Status value={status}/></View>
                    </View>
                    <Text style={styles.meta}>
                      {it.country || it.city || "—"} · #{it.id ?? "—"}
                    </Text>
                    {decidePath && (kind === "beauty" ? isAdmin : isSuperAdmin) ? (
                      <View style={styles.actions}>
                        <ActionChip
                          label={tr("Approve")}
                          tone="ok"
                          disabled={!isAdmin || busyId === `v-${kind}-${it.id}`}
                          onPress={() =>
                            void runAction(`v-${kind}-${it.id}`, decidePath, {
                              method: kind === "restaurants" ? "PATCH" : "POST",
                              body:
                                kind === "restaurants"
                                  ? { decision: "approved" }
                                  : { decision: "approve" },
                              confirm: tr("Approve {0}?", title),
                            })
                          }
                        />
                        <ActionChip
                          label={tr("Reject")}
                          tone="danger"
                          disabled={!isAdmin || busyId === `v-${kind}-${it.id}`}
                          onPress={() =>
                            void runAction(`v-${kind}-${it.id}`, decidePath, {
                              method: kind === "restaurants" ? "PATCH" : "POST",
                              body: { decision: kind === "restaurants" ? "rejected" : "reject" },
                              reasonKey: kind === "restaurants" ? "note" : "reason",
                              confirm: tr("Reject {0}?", title),
                            })
                          }
                        />
                        {kind === "restaurants" && it.id ? (
                          <ActionChip
                            label={tr("Open")}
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

          {kind === "users"
            ? visibleItems.map((u) => (
                <View key={u.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <View style={styles.record}><Avatar name={u.name||u.email||"?"} uri={u.avatar}/><Text style={styles.rowTitle}>{u.name || u.email}</Text></View>
                  <Text style={styles.meta}>
                    {u.email} · {u.country || "—"} · {ui.tr("role_"+(u.isSuperAdmin ? "superadmin" : u.role || "user"), u.role)}
                  </Text>
                  <AccountModerationStatus user={u} />
                  <View style={styles.actions}>
                    {u.isBanned ? (
                      <ActionChip
                        label={tr("Unban")}
                        tone="ok"
                        disabled={busyId === `u-${u.id}` || !isAdmin}
                        onPress={() =>
                          void runAction(`u-${u.id}`, `/admin/users/${u.id}/unban`, {
                            confirm: tr("Unban {0}?", u.email || u.name),
                          })
                        }
                      />
                    ) : (
                      <ActionChip
                        label={tr("Ban")}
                        tone="danger"
                        disabled={busyId === `u-${u.id}` || !isAdmin}
                        onPress={() => openUserModeration(u, "ban")}
                      />
                    )}
                    <ActionChip
                      label={u.isRestricted ? tr("Unrestrict") : tr("Restrict")}
                      disabled={busyId === `u-${u.id}`}
                      onPress={() => u.isRestricted ? void runAction(`u-${u.id}`, `/admin/users/${u.id}/unrestrict`, { confirm: tr("Lift the suspension of {0}?", u.name || u.email) }) : openUserModeration(u, "restrict")}
                    />
                    <ActionChip
                      label={u.isVerified ? tr("Unverify") : tr("Verify")}
                      disabled={busyId === `u-${u.id}`}
                      onPress={() =>
                        void runAction(
                          `u-${u.id}`,
                          `/admin/users/${u.id}/${u.isVerified ? "unverify" : "verify"}`,
                          { confirm: tr(u.isVerified ? "Remove the verified badge of {0}?" : "Give {0} the verified badge?", u.name || u.email) },
                        )
                      }
                    />
                  </View>
                </View>
              ))
            : null}

          {kind === "listings"
            ? visibleItems.map((l) => (
                <ListingRecord key={l.id} row={l} testID={`admin-listings-card-${l.id}`} open={selected===l.id}
                   select={()=>setSelected(l.id)} close={()=>setSelected(null)}>
                  <Text style={styles.meta}>
                    #{l.id} · {l.country || "—"} · {ui.tr(l.status||"—")}
                    {l.isBoosted ? ` · ${tr("Boosted")}` : ""}
                    {l.isFeatured ? ` · ${tr("Featured")}` : ""}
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
                      label={l.isFeatured ? tr("Unfeature") : tr("Feature")}
                      tone="ok"
                      disabled={!isAdmin || busyId === `l-${l.id}`}
                      onPress={() =>
                        void runAction(`l-${l.id}`, `/admin/listings/${l.id}/feature`, {
                          method: "POST",
                          body: { featured: !l.isFeatured },
                          confirm: tr(l.isFeatured ? "Stop featuring listing #{0}?" : "Feature listing #{0}?", l.id),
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
                          confirm: tr("Give {0} free boost days to listing #{1}?", 7, l.id),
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
                          confirm: tr("Give {0} free boost days to listing #{1}?", 3, l.id),
                        })
                      }
                    />
                    </>}
                    <ActionChip
                      label={t("admin_listings_suspend") || "Suspend"}
                      tone="danger"
                      disabled={busyId === `l-sus-${l.id}`}
                      onPress={() =>
                        void runAction(`l-sus-${l.id}`, `/admin/moderation/${l.id}/suspend`, {
                          method: "POST",
                          reasonKey: "reason",
                          confirm: tr("Suspend listing #{0}?", l.id),
                        })
                      }
                    />
                    <ActionChip
                      label={t("admin_listings_remove") || "Remove"}
                      tone="danger"
                      disabled={busyId === `l-${l.id}`}
                      onPress={() =>
                        void runAction(`l-${l.id}`, `/admin/listings/${l.id}/remove`, {
                          reasonKey: "reason",
                          confirm: tr("Remove listing #{0}?", l.id),
                        })
                      }
                    />
                    <ActionChip
                      label={t("admin_listings_open") || "Open"}
                      onPress={()=>{setSelected(null);router.push(`/listing/${l.id}`);}}
                    />
                  </View>
                </ListingRecord>
              ))
            : null}

          {kind === "moderation" && items.length > 0 ? (
            <>
              {filter==="pending"&&<Pressable style={[styles.row,{alignItems:"center"}]} accessibilityRole="button"
                onPress={()=>setBulk(!bulk)} accessibilityState={{expanded:bulk}}>
                <TileIcon name="check-square"/>
                <Text style={[styles.rowTitle,{flex:1}]}>{tr("Actions for all listings shown")} · {visibleIds.length}</Text>
                <Feather name={bulk?"chevron-up":"chevron-down"} color={ui.green} size={18}/>
              </Pressable>}
              {bulk&&filter==="pending"&&<View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Actions for all listings shown")} · {visibleIds.length}</Text>
                <Input accessibilityLabel={tr("Reason")} style={[styles.input,{color:surface.text}]} multiline maxLength={450} placeholderTextColor={surface.muted} placeholder={tr("Explain why it is rejected and what the seller must fix")} value={rejectNotes["bulk"]??""} onChangeText={value=>setRejectNotes(prev=>({...prev,["bulk"]:value}))}/>
                    <View style={styles.actions}>
                  <ActionChip
                    label={tr("Approve all shown")}
                    tone="ok"
                    disabled={!!busyId || refreshing || !visibleIds.length}
                    onPress={() =>
                      void runAction("bulk-mod", "/admin/moderation/bulk", {
                        method: "POST",
                        body: {
                          action: "approve",
                          ids: visibleIds,
                        },
                        confirm: tr("Approve {0} listings?", visibleIds.length),
                      })
                    }
                  />
                  <ActionChip
                    label={tr("Reject all shown")}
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
                        confirm: tr("Reject {0} listings?", visibleIds.length),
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
                    <Input accessibilityLabel={tr("Reason")} style={[styles.input,{color:surface.text}]} multiline maxLength={450} placeholderTextColor={surface.muted} placeholder={tr("Explain why it is rejected and what the seller must fix")} value={rejectNotes[String(id)]??""} onChangeText={value=>setRejectNotes(prev=>({...prev,[String(id)]:value}))}/>
                    <View style={[styles.actions,{flexDirection:"row-reverse"}]}>
                      <ActionChip wide
                        label={ui.tr("approve")}
                        tone="ok"
                        disabled={!id || !!busyId || refreshing}
                        onPress={() => void runAction(`m-${id}`, `/admin/moderation/${id}/approve`, { confirm: tr("Approve this listing?") })}
                      />
                      <ActionChip wide
                        label={ui.tr("reject")}
                        tone="danger"
                        disabled={!rejectNotes[String(id)]?.trim() || !id || !!busyId || refreshing}
                        onPress={() =>
                          void runAction(`m-${id}`, `/admin/moderation/${id}/reject`, {
                            body: { reason: rejectNotes[String(id)]?.trim() },
                            confirm: tr("Reject this listing?"),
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
                            reasonKey: "reason",
                            confirm: tr("Suspend this listing?"),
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
                            confirm: tr("Give {0} free boost days to listing #{1}?", 7, id),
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
            <View key={order.id} style={[styles.card,{backgroundColor:surface.card,borderColor:surface.border}]}>
              <View style={styles.record}>
                <TileIcon name="box"/>
                <View style={{flex:1}}>
                  <Text style={styles.rowTitle}>{order.orderRef}</Text>
                  <Status value={order.orderStatus||"—"}/>
                </View>
              </View>
              <Text style={styles.rowTitle}>{order.listingTitle || tr("Listing title unavailable")}</Text>
              <Text style={styles.meta}>{order.listingCountry || "—"} · {order.paymentMethod} · {formatWhen(order.createdAt)}</Text>
            </View>
          ))}
          {["payments","refunds","stripe"].includes(kind) && visibleItems.map(p => (
            <React.Fragment key={p.id}>
              <MoneyRecord title={p.listingTitle || p.userName || ui.tr("payments")+" #"+p.id}
                subtitle={"#"+p.id+" · "+(p.paymentMethod||p.type||"—")} name={p.userName}
                status={p.paymentStatus||p.status||"—"}
                amount={amountText(kind==="stripe"?p.amountCents/100:p.amount,p.currency||"USD")}
                onPress={()=>setSelected(p.id)}/>
              {selected===p.id&&<ControlSheet title={ui.tr("paymentDetail")} close={()=>{setSelected(null);setReview(null);setCode("");setReason("");setReference("");}}>
              <Text style={styles.rowTitle}>{p.listingTitle || `${ui.tr("payments")} #${p.id}`} · {ui.tr(p.paymentStatus || p.status || "—")}</Text>
              <Text style={styles.statValue}>{amountText(kind==="stripe"?p.amountCents/100:p.amount,p.currency||"USD")}</Text>
              <Text style={styles.meta}>#{p.id} · {p.paymentMethod || p.type || "—"} · {formatWhen(p.createdAt)}</Text>
              {kind === "payments" && finance && p.status === "pending" &&
                <ActionChip label={p.stripeManaged ? tr("Check with Stripe") : tr("Review receipt")} onPress={() => reviewPayment(p.id,false)} />}
              {kind === "payments" && isSuperAdmin && p.status === "completed" && p.stripeManaged === false && Number(p.amount) > 0 &&
                <ActionChip label={tr("Record offline refund")} tone="danger" onPress={() => reviewPayment(p.id,true)} />}
              {kind === "payments" && finance && review?.id === p.id && <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                {review?.refund && <Text style={styles.meta}>{tr("Only record funds already returned. This action does not transfer money.")}</Text>}
                {!p.stripeManaged && <>
                  <Input style={styles.input} placeholder={tr("Receipt reference")} value={reference} onChangeText={setReference} maxLength={100} />
                  <Input style={styles.input} placeholder={tr("Reason (at least 10 characters)")} value={reason} onChangeText={setReason} maxLength={350} multiline />
                </>}
                <Input style={styles.input} placeholder={tr("MFA code if enrolled")} value={code} onChangeText={setCode} secureTextEntry />
                <View style={styles.actions}>
                  <ActionChip label={tr("Cancel")} onPress={() => { setReview(null); setCode(""); }} />
                  <ActionChip label={tr("Confirm")} disabled={!!busyId || (!p.stripeManaged && (!reference.trim() || reason.trim().length < 10))}
                    onPress={() => void runAction(`payment-${p.id}`, `/admin/payments/${p.id}/${review?.refund ? "refund" : "mark-verified"}`, {
                      confirm: `${tr(review?.refund ? "Record offline refund" : "Verify payment")} #${p.id} · ${p.currency} ${p.amount}?`,
                      body: {mfaCode:code.trim() || undefined, ...(review?.refund
                        ? {reason: reason.trim() + " · " + reference.trim()}
                        : {evidenceReason:reason.trim(), evidenceRef:reference.trim()})},
                    })} />
                </View>
              </View>}
              {kind === "payments" && isSuperAdmin && p.stripeManaged &&
                <ActionChip label={tr("Stripe transactions")} onPress={()=>{setSelected(null);router.push("/admin/stripe-transactions" as any);}} />}
              </ControlSheet>}
            </React.Fragment>
          ))}
          {["orders","stripe","payments","refunds"].includes(kind) && <View style={styles.actions}>
            <ActionChip label={tr("Previous")} disabled={page === 1} onPress={() => setPage(page - 1)} />
            <Text style={styles.meta}>{page}</Text>
            <ActionChip label={tr("Next")} disabled={kind === "stripe" ? !(page < extra?.totalPages) : items.length < 50} onPress={() => setPage(page + 1)} />
          </View>}
          {kind === "ai" && extra && <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
            <Text style={[styles.rowTitle, { color: surface.text }]}>{[extra.primaryProvider, extra.activeModel].filter(Boolean).join(" · ") || "—"}</Text>
            <Text style={styles.meta}>{tr("AI")} · {tr(extra.masterEnabled ? "Active" : "Inactive")}</Text>
            <Text style={styles.meta}>Gemini · {tr(extra.geminiConfigured ? "Configured" : "Not configured")}</Text>
          </View>}
          {kind === "activity" && <>
            {activityId != null && <ActionChip label={tr("All users")} onPress={() => setActivityId(null)} />}
            {extra && <Text style={styles.meta}>{tr("{0} listings · {1} purchases · {2} sales (30 latest)", extra.listings, extra.purchases, extra.sales)}</Text>}
            {visibleItems.map((row,i) => <View key={row.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              {activityId == null ? <Pressable accessibilityRole="button" style={styles.record} onPress={() => setActivityId(row.id)}>
                <Avatar name={row.name || row.email || "?"} uri={row.avatar}/>
                <View style={{flex:1}}><Text style={styles.rowTitle}>{row.name || row.email || `#${row.id}`}</Text><Text style={styles.meta}>{row.country || "—"}</Text></View>
                <Feather name="chevron-right" size={18} color={ui.muted}/>
              </Pressable> : <>
                <Text style={styles.rowTitle}>{actionText(row.action || "login")}</Text>
                <Text style={styles.meta}>{[formatWhen(row.createdAt), row.ip].filter(Boolean).join(" · ")}</Text>
                {row.userAgent ? <Text style={styles.meta} numberOfLines={2}>{row.userAgent}</Text> : null}
              </>}
            </View>)}
          </>}

          {kind === "boosts"
            ? visibleItems.map((b) => (
                <View key={b.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{b.listingTitle || tr("Boost #{0}", b.id)}</Text>
                  <Status value={boostStatus(b) || "—"}/>
                  <Text style={styles.meta}>
                    #{b.id} · {b.sellerName || "—"} · {amountText(b.price, "USD")} · {b.paymentMethod || "—"} · {formatWhen(b.createdAt)}
                  </Text>
                  {isAdmin && boostCanBeDecided(b) ? <View style={styles.actions}>
                    <ActionChip
                      label={tr("Approve")}
                      tone="ok"
                      disabled={busyId === `b-${b.id}`}
                      onPress={() => void runAction(`b-${b.id}`, `/admin/boosts/${b.id}/approve`, { confirm: tr("Approve boost #{0}? The payment will be marked as received.", b.id) })}
                    />
                    <ActionChip
                      label={tr("Reject")}
                      tone="danger"
                      disabled={busyId === `b-${b.id}`}
                      onPress={() => void runAction(`b-${b.id}`, `/admin/boosts/${b.id}/reject`, { reasonKey: "reason", confirm: tr("Reject boost #{0}?", b.id) })}
                    />
                  </View> : null}
                </View>
              ))
            : null}

          {kind === "support" || kind === "live-support"
            ? visibleItems.map((t) => (
                <Pressable
                  key={t.id}
                  style={styles.row}
                  onPress={() => router.push(`/admin/support/${t.id}` as any)}
                >
                  <TileIcon name="message-square"/>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: surface.text }]}>
                      #{t.ticketRef || t.id} · {t.subject}
                    </Text>
                    <Text style={styles.meta}>
                      {ui.tr(t.status, String(t.status || "—").replace(/_/g, " "))} · {t.userName || "—"} · {formatWhen(t.lastMessageAt || t.createdAt)}
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={18} color="#94A3B8" />
                </Pressable>
              ))
            : null}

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
                      {v.title || v.listingTitle || tr("Boost #{0}", id)}
                    </Text>
                    <Text style={styles.meta}>
                      {v.listingCountry || v.country || "—"} · {ui.tr(boostStatus(v), boostStatus(v).replace(/_/g, " ") || "—")} · {tr("Listing")} #{v.listingId ?? "—"} · #{id}
                    </Text>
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
                    <View style={styles.actions}>
                      {isAdmin && boostCanBeDecided(v) ? <><ActionChip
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
                            reasonKey: "reason",
                            confirm: t("admin_promo_rejectConfirm") || "Reject this promotional campaign?",
                          })
                        }
                      /></> : null}
                      {v.listingId ? (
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
                  <View style={styles.record}><Avatar name={u.name||u.email||"?"} uri={u.avatar}/><Text style={styles.rowTitle}>{u.name || u.email}</Text></View>
                  <Text style={styles.meta}>
                    {ui.tr("role_"+(u.isSuperAdmin ? "superadmin" : u.role || "admin"), u.role)} · {u.adminScopeCountry || ui.tr("global")}
                  </Text>
                </View>
              ))
            : null}

          {kind === "security"
            ? visibleItems.map((log, i) => (
                <View key={log.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{actionText(log.action || log.type)}</Text>
                  <Text style={styles.meta}>
                    {log.adminName || `#${log.adminId ?? "—"}`} · {log.targetType || "—"}{log.targetId != null ? ` #${log.targetId}` : ""} · {formatWhen(log.createdAt)}
                  </Text>
                  {log.details ? <Text style={styles.meta} numberOfLines={3}>{String(log.details)}</Text> : null}
                </View>
              ))
            : null}

{kind==="deliveries"?<AdminHandoffs/>:null}
          {kind==="deliveries" && reviewId ? <ActionChip label={`#${reviewId} · ${ui.tr("deliveries")} ×`} onPress={()=>router.replace("/admin/deliveries" as any)}/> : null}
          {kind === "deliveries"
            ? visibleItems.map((d, i) => (
                <View key={d.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <View style={styles.record}><TileIcon name="truck"/><Text style={styles.rowTitle}>{ui.tr("delivery")} #{d.id}</Text><Status value={d.status||"—"}/></View>
                  <Text style={styles.meta}>
                    {[d.sellerName && `${tr("Seller")}: ${d.sellerName}`, (d.driverName || d.driver?.name) && `${tr("Driver")}: ${d.driverName || d.driver.name}`, [d.deliveryCity, d.country].filter(Boolean).join(", "), formatWhen(d.createdAt)].filter(Boolean).join(" · ")}
                  </Text>
                  {deliveryReviewActions(d)}
                </View>
              ))
            : null}

          {kind === "driver-applications"
            ? visibleItems.map((app) => (
                <View key={app.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <View style={styles.record}><Avatar name={applicantName(app)} uri={app.userAvatar}/>
                    <View style={{flex:1}}><Text style={styles.rowTitle}>{applicantName(app)}</Text><Status value={app.status||"—"}/></View>
                  </View>
                  <Text style={styles.meta}>
                    {[app.city, app.country].filter(Boolean).join(", ") || "—"} · {app.callPhone || app.whatsappNumber || "—"} · {formatWhen(app.createdAt)}
                  </Text>
                  <View style={styles.actions}>
                    <ActionChip label={tr("View file and documents")} onPress={() => setSelected(app.id)} />
                  </View>
                  {selected === app.id && <DriverApplicationDetails application={app} close={() => setSelected(null)}>
                    {isAdmin && applicationCanBeDecided(app) ? <View style={styles.actions}>
                      <ActionChip
                        label={tr("Approve")}
                        tone="ok"
                        disabled={!!busyId}
                        onPress={() =>
                          void runAction(`drv-${app.id}`, `/admin/delivery/applications/${app.id}/approve`, {
                            method: "PATCH",
                            body: {},
                            confirm: tr("Approve {0} as a driver? Check the documents first.", applicantName(app)),
                          })
                        }
                      />
                      <ActionChip
                        label={tr("Reject")}
                        tone="danger"
                        disabled={!!busyId}
                        onPress={() =>
                          void runAction(`drv-${app.id}`, `/admin/delivery/applications/${app.id}/reject`, {
                            method: "PATCH",
                            reasonKey: "adminNote",
                            confirm: tr("Reject the application of {0}?", applicantName(app)),
                          })
                        }
                      />
                    </View> : null}
                  </DriverApplicationDetails>}
                </View>
              ))
            : null}

          {kind === "tv" ? (
            <>
              {(isAdmin || isSuperAdmin) ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Add content")}</Text>
                  <Input
                    value={importQ}
                    onChangeText={setImportQ}
                    placeholder={tr("Search Archive.org / TVMaze…")}
                    placeholderTextColor="#94A3B8"
                    style={styles.input}
                    autoCapitalize="none"
                  />
                  <View style={styles.actions}>
                    <ActionChip
                      label={tr("Archive.org")}
                      tone={tvImportSource === "archive" ? "ok" : "neutral"}
                      disabled={importBusy}
                      onPress={() => setTvImportSource("archive")}
                    />
                    <ActionChip
                      label={tr("TVMaze")}
                      tone={tvImportSource === "tvmaze" ? "ok" : "neutral"}
                      disabled={importBusy}
                      onPress={() => setTvImportSource("tvmaze")}
                    />
                    <ActionChip
                      label={importBusy ? "…" : tr("Search")}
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
                            label={tr("Add program")}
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
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Broadcast control")}</Text>
                  <Text style={styles.meta}>
                    {ui.tr(String(extra?.viewers?.state || "—"), String(extra?.viewers?.state || "—"))} · {tr("{0} viewers", extra?.viewers?.viewerCount ?? "—")}
                  </Text>
                  <View style={styles.actions}>
                    <ActionChip
                      label={tr("Play")}
                      tone="ok"
                      disabled={busyId === "tv-play"}
                      onPress={() =>
                        void runAction("tv-play", "/admin/tv/broadcast/play", {
                          method: "POST",
                          body: items[0]?.id ? { programId: items[0].id } : {},
                          confirm: tr("Start the live broadcast?"),
                        })
                      }
                    />
                    <ActionChip
                      label={tr("Pause")}
                      disabled={busyId === "tv-pause"}
                      onPress={() =>
                        void runAction("tv-pause", "/admin/tv/broadcast/pause", {
                          method: "POST",
                          body: {},
                        })
                      }
                    />
                    <ActionChip
                      label={tr("Stop")}
                      tone="danger"
                      disabled={busyId === "tv-stop"}
                      onPress={() =>
                        void runAction("tv-stop", "/admin/tv/broadcast/stop", {
                          method: "POST",
                          body: {},
                          confirm: tr("Stop live broadcast?"),
                        })
                      }
                    />
                  </View>
                </View>
              ) : null}
              {(extra?.series as any[] | undefined)?.length ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Series")}</Text>
                  {(extra.series as any[]).slice(0, 12).map((s) => (
                    <View key={s.id} style={{ marginTop: 8, gap: 6 }}>
                      <Text style={styles.meta}>
                        #{s.id} {s.title || s.name} · {ui.tr(s.isActive === false ? "inactive" : "active")}
                      </Text>
                      {(isAdmin || isSuperAdmin) ? (
                        <View style={styles.actions}>
                          <ActionChip
                            label={s.isActive === false ? tr("Activate") : tr("Deactivate")}
                            tone={s.isActive === false ? "ok" : "danger"}
                            disabled={busyId === `tvs-${s.id}`}
                            onPress={() =>
                              void runAction(`tvs-${s.id}`, `/admin/tv/series/${s.id}`, {
                                method: "PUT",
                                body: { isActive: s.isActive === false },
                                confirm: s.isActive === false ? undefined : tr("Hide {0} from Flexa TV?", s.title || s.name),
                              })
                            }
                          />
                          <ActionChip
                            label={tr("Delete")}
                            tone="danger"
                            disabled={busyId === `tvsdel-${s.id}`}
                            onPress={() =>
                              void runAction(`tvsdel-${s.id}`, `/admin/tv/series/${s.id}`, {
                                method: "DELETE",
                                confirm: tr("Delete series #{0}?", s.id),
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
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{p.title || p.name || `#${p.id}`}</Text>
                  <Text style={styles.meta}>
                    {p.type || p.category || "—"} · {ui.tr(p.isActive === false ? "inactive" : "active")}
                    {p.isFeatured ? ` · ${tr("Featured")}` : ""} · {formatWhen(p.createdAt)}
                  </Text>
                  {(isAdmin || isSuperAdmin) && p.id ? (
                    <View style={styles.actions}>
                      <ActionChip
                        label={p.isActive === false ? tr("Activate") : tr("Deactivate")}
                        tone={p.isActive === false ? "ok" : "danger"}
                        disabled={busyId === `tv-${p.id}`}
                        onPress={() =>
                          void runAction(`tv-${p.id}`, `/admin/tv/programs/${p.id}`, {
                            method: "PUT",
                            body: { isActive: p.isActive === false },
                            confirm: p.isActive === false ? undefined : tr("Hide {0} from Flexa TV?", p.title || p.name),
                          })
                        }
                      />
                      <ActionChip
                        label={p.isFeatured ? tr("Unfeature") : tr("Feature")}
                        disabled={busyId === `tvf-${p.id}`}
                        onPress={() =>
                          void runAction(`tvf-${p.id}`, `/admin/tv/programs/${p.id}`, {
                            method: "PUT",
                            body: { isFeatured: !p.isFeatured },
                          })
                        }
                      />
                      <ActionChip
                        label={String(p.type || "").toLowerCase() === "live" ? tr("Make program") : tr("Go live")}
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
                                ? tr("Switch #{0} back to program?", p.id)
                                : tr("Make #{0} live now?", p.id),
                          })
                        }
                      />
                      <ActionChip
                        label={tr("Broadcast this")}
                        disabled={busyId === `tvb-${p.id}`}
                        onPress={() =>
                          void runAction(`tvb-${p.id}`, "/admin/tv/broadcast/play", {
                            method: "POST",
                            body: { programId: p.id },
                            confirm: tr("Broadcast {0} live now?", p.title || p.name),
                          })
                        }
                      />
                      <ActionChip
                        label={tr("Delete")}
                        tone="danger"
                        disabled={busyId === `tvd-${p.id}`}
                        onPress={() =>
                          void runAction(`tvd-${p.id}`, `/admin/tv/programs/${p.id}`, {
                            method: "DELETE",
                            confirm: tr("Delete program #{0}?", p.id),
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
              {!enabled && <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Flexa Music is temporarily disabled.")}</Text>}
              {extra?.stats || extra?.storage || extra?.providers ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Music figures")}</Text>
                  <Text style={styles.meta}>
                    {tr("Impressions")} {extra?.stats?.total_valid_impressions ?? "—"}
                    {" · "}{tr("Files waiting")} {extra?.storage?.pending_count ?? extra?.storage?.pendingCount ?? "—"}
                    {" · "}{((Number(extra?.storage?.estimated_storage_bytes ?? extra?.storage?.estimatedStorageBytes) || 0) / 1048576).toFixed(1)} MB
                  </Text>
                  {extra?.providers?.connected ? (
                    <Text style={styles.meta}>
                      {tr("Sources")}:{" "}
                      {Object.entries(extra.providers.connected as Record<string, boolean>)
                        .filter(([, on]) => on)
                        .map(([k]) => k)
                        .join(", ") || tr("Not configured")}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {enabled && (isAdmin || isSuperAdmin) ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Add content")}</Text>
                  <Input
                    value={importQ}
                    onChangeText={setImportQ}
                    placeholder={tr("Search Jamendo / Pixabay…")}
                    placeholderTextColor="#94A3B8"
                    style={styles.input}
                    autoCapitalize="none"
                  />
                  <View style={styles.actions}>
                    <ActionChip
                      label={importBusy ? "…" : tr("Jamendo")}
                      tone="ok"
                      disabled={importBusy}
                      onPress={() => void searchMusicImport("jamendo")}
                    />
                    <ActionChip
                      label={importBusy ? "…" : tr("Pixabay")}
                      disabled={importBusy}
                      onPress={() => void searchMusicImport("pixabay")}
                    />
                    <ActionChip
                      label={tr("Bulk Jamendo 20")}
                      disabled={busyId === "jam-bulk" || importBusy}
                      onPress={() =>
                        void runAction("jam-bulk", "/admin/music/jamendo/bulk", {
                          method: "POST",
                          body: { count: 20 },
                          confirm: tr("Import 20 popular Jamendo tracks?"),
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
                            label={tr("Import")}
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
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Create playlist")}</Text>
                  <Input
                    value={playlistTitle}
                    onChangeText={setPlaylistTitle}
                    placeholder={tr("Playlist title")}
                    placeholderTextColor="#94A3B8"
                    style={styles.input}
                  />
                  <View style={styles.actions}>
                    <ActionChip
                      label={tr("Create")}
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
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Songs waiting")}</Text>
                  <View style={styles.actions}>
                    <ActionChip
                      label={tr("Approve all pending")}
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
                          confirm: tr("Approve {0} pending tracks?", ids.length),
                        });
                      }}
                    />
                  </View>
                </View>
              ) : null}
              {(extra?.playlists as any[] | undefined)?.length ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Playlists")}</Text>
                  {(extra.playlists as any[]).slice(0, 10).map((pl) => (
                    <View key={pl.id} style={{ marginTop: 8, gap: 6 }}>
                      <Text style={styles.meta}>
                        #{pl.id} {pl.title || pl.name} · {tr("{0} songs", pl.track_count ?? pl.trackCount ?? "—")}
                        {pl.is_featured || pl.isFeatured ? ` · ${tr("Featured")}` : ""}
                      </Text>
                      {enabled && (isAdmin || isSuperAdmin) ? (
                        <View style={styles.actions}>
                          <ActionChip
                            label={pl.is_featured || pl.isFeatured ? tr("Unfeature") : tr("Feature")}
                            disabled={busyId === `mpl-${pl.id}`}
                            onPress={() =>
                              void runAction(`mpl-${pl.id}`, `/admin/music/playlists/${pl.id}`, {
                                method: "PUT",
                                body: { is_featured: !(pl.is_featured || pl.isFeatured) },
                              })
                            }
                          />
                          <ActionChip
                            label={tr("Delete")}
                            tone="danger"
                            disabled={busyId === `mpldel-${pl.id}`}
                            onPress={() =>
                              void runAction(`mpldel-${pl.id}`, `/admin/music/playlists/${pl.id}`, {
                                method: "DELETE",
                                confirm: tr("Delete playlist #{0}?", pl.id),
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
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Artists")}</Text>
                  {(extra.artists as any[]).slice(0, 12).map((a, i) => {
                    const name = a.artist || a.name || a.artistName || `Artist ${i}`;
                    const verified = !!(a.is_verified || a.isVerified || a.is_artist_verified);
                    return (
                      <View key={`${name}-${i}`} style={{ marginTop: 8, gap: 6 }}>
                        <Text style={styles.meta}>
                          {name} · {ui.tr(verified ? "verified" : "unverified")} · {tr("{0} songs", a.track_count ?? a.count ?? "—")}
                        </Text>
                        {enabled && (isAdmin || isSuperAdmin) ? (
                          <View style={styles.actions}>
                            <ActionChip
                              label={verified ? tr("Unverify") : tr("Verify")}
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
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Music reports")}</Text>
                  {(extra.reports as any[]).slice(0, 8).map((r) => (
                    <View key={r.id} style={{ marginTop: 8, gap: 6 }}>
                      <Text style={styles.meta}>
                        #{r.id} · {tr("Track")} #{r.targetId} · {r.reason} · {ui.tr(String(r.status), String(r.status))}
                      </Text>
                      <View style={styles.actions}>
                        <ActionChip
                          label={tr("Review")}
                          disabled={busyId === `mrep-${r.id}`}
                          onPress={() =>
                            void runAction(`mrep-${r.id}`, `/admin/reports/${r.id}`, {
                              method: "PATCH",
                              body: { status: "reviewing" },
                            })
                          }
                        />
                        <ActionChip
                          label={tr("Takedown")}
                          tone="danger"
                          disabled={busyId === `mtd-${r.id}`}
                          onPress={() =>
                            void runAction(`mtd-${r.id}`, `/admin/reports/${r.id}`, {
                              method: "PATCH",
                              body: { status: "taken_down" },
                              confirm: tr("Take down track #{0}? Artist will be notified.", r.targetId),
                            })
                          }
                        />
                        <ActionChip
                          label={tr("Resolve")}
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
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{t.title || t.name || `#${t.id}`}</Text>
                  <Text style={styles.meta}>
                    {t.artist || "—"} ·{" "}
                    {ui.tr(t.is_active === false || t.isActive === false ? "inactive" : "active")}
                    {t.is_featured || t.isFeatured ? ` · ${tr("Featured")}` : ""}
                    {t.copyright_status ? ` · ${t.copyright_status}` : ""}
                  </Text>
                  {enabled && (isAdmin || isSuperAdmin) ? (
                    <View style={styles.actions}>
                      {(t.is_active === false || t.isActive === false) ? (
                        <ActionChip
                          label={tr("Approve")}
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
                          label={tr("Deactivate")}
                          tone="danger"
                          disabled={busyId === `mde-${t.id}`}
                          onPress={() =>
                            void runAction(`mde-${t.id}`, "/admin/music/bulk-action", {
                              method: "POST",
                              body: { action: "reject", ids: [t.id] },
                              confirm: tr("Deactivate \"{0}\"?", t.title),
                            })
                          }
                        />
                      )}
                      <ActionChip
                        label={t.is_featured || t.isFeatured ? tr("Unfeature") : tr("Feature")}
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
                        label={tr("Copyright OK")}
                        disabled={busyId === `mc-${t.id}`}
                        onPress={() =>
                          void runAction(`mc-${t.id}`, `/admin/music/${t.id}/copyright`, {
                            method: "PUT",
                            body: { copyright_status: "verified" },
                          })
                        }
                      />
                      <ActionChip
                        label={tr("DMCA flag")}
                        tone="danger"
                        disabled={busyId === `mcd-${t.id}`}
                        onPress={() =>
                          void runAction(`mcd-${t.id}`, `/admin/music/${t.id}/copyright`, {
                            method: "PUT",
                            body: { copyright_status: "dmca" },
                            confirm: tr("Flag \"{0}\" as DMCA?", t.title),
                          })
                        }
                      />
                      <ActionChip
                        label={tr("Free")}
                        disabled={busyId === `mmf-${t.id}`}
                        onPress={() =>
                          void runAction(`mmf-${t.id}`, `/admin/music/${t.id}/monetization`, {
                            method: "PUT",
                            body: { monetization_type: "free", price_usd: 0 },
                            confirm: tr("Make {0} free?", t.title),
                          })
                        }
                      />
                      <ActionChip
                        label={tr("Paid $0.99")}
                        disabled={busyId === `mmp-${t.id}`}
                        onPress={() =>
                          void runAction(`mmp-${t.id}`, `/admin/music/${t.id}/monetization`, {
                            method: "PUT",
                            body: { monetization_type: "paid", price_usd: 0.99 },
                            confirm: tr("Sell {0} for $0.99?", t.title),
                          })
                        }
                      />
                      <ActionChip
                        label={tr("Delete")}
                        tone="danger"
                        disabled={busyId === `mdel-${t.id}`}
                        onPress={() =>
                          void runAction(`mdel-${t.id}`, "/admin/music/bulk-action", {
                            method: "POST",
                            body: { action: "delete", ids: [t.id] },
                            confirm: tr("Permanently delete \"{0}\"?", t.title),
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
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{actionText(l.actionType || l.action)}</Text>
                  <Text style={styles.meta}>
                    {l.actorName || l.adminName || `#${l.actorId ?? l.adminId ?? "—"}`} · {l.targetType || "—"}{" "}
                    {l.targetId != null ? `#${l.targetId}` : ""} · {formatWhen(l.createdAt)}
                  </Text>
                  {l.description || l.details ? <Text style={styles.meta} numberOfLines={3}>{String(l.description || l.details)}</Text> : null}
                </View>
              ))
            : null}

          {kind === "vip"
            ? visibleItems.map((s, i) => (
                <View key={s.id ?? s.userId ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>
                    {s.userName || s.email || `#${s.userId}`} · {s.plan || tr("VIP")}
                  </Text>
                  <Text style={styles.meta}>
                    {ui.tr(s.status || "—")} · {tr("Ends {0}", formatWhen(s.expiresAt || s.endsAt) || "—")}
                  </Text>
                  {isSuperAdmin && s.userId && s.status === "active" ? (
                    <View style={styles.actions}>
                      <ActionChip
                        label={tr("Revoke")}
                        tone="danger"
                        disabled={busyId === `vip-${s.userId}`}
                        onPress={() =>
                          void runAction(`vip-${s.userId}`, "/admin/subscriptions/revoke", {
                            body: { userId: s.userId },
                            confirm: tr("Revoke VIP for {0}?", s.email || s.userName),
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
              {visibleItems.map((row) => (
                <View key={row.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={styles.statLabel}>{row.label}</Text>
                  <Text style={styles.statValue}>{String(row.value)}</Text>
                </View>
              ))}
              {isSuperAdmin ? (
                <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Update HTG rate")}</Text>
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
                        Alert.alert(tr("Saved"), tr("FX display rates updated."));
                        await load("refresh");
                      } catch (e) {
                        Alert.alert(tr("Save failed"), e instanceof Error ? e.message : tr("Try again"));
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
                  <Text style={[styles.rowTitle, { color: surface.text }]}>
                    {r.reason || r.type || `#${r.id}`}
                  </Text>
                  <Status value={r.status||"pending"}/>
                  <Text style={styles.meta}>
                    {ui.tr("target_"+r.targetType, r.targetType || "—")} #{r.targetId ?? "—"} · {r.reporterName || "—"} · {formatWhen(r.createdAt)}
                  </Text>
                  {(isAdmin || isModerator) && canBeDecided(r) ? <View style={styles.actions}>
                    <ActionChip
                      label={tr("Dismiss")}
                      disabled={busyId === `rep-${r.id}`}
                      onPress={() =>
                        void runAction(`rep-${r.id}`, `/admin/reports/${r.id}/decision`, {
                          body: { decision: "dismiss" },
                          reasonKey: "resolution",
                          confirm: tr("Dismiss report #{0}?", r.id),
                        })
                      }
                    />
                    <ActionChip
                      label={tr("Resolve")}
                      tone="ok"
                      disabled={busyId === `rep-${r.id}`}
                      onPress={() =>
                        void runAction(`rep-${r.id}`, `/admin/reports/${r.id}/decision`, {
                          body: { decision: "resolve" },
                          reasonKey: "resolution",
                          confirm: tr("Resolve report #{0}?", r.id),
                        })
                      }
                    />
                  </View> : null}
                </View>
              ))
            : null}

          {kind === "appeals"
            ? visibleItems.map((a, i) => (
                <View key={a.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>
                    {tr("Appeal #{0}", a.id)} · {ui.tr("target_"+a.targetType, a.targetType || "—")} #{a.targetId ?? "—"}
                  </Text>
                  <Status value={a.decision || a.status || "pending"}/>
                  <Text style={styles.meta}>
                    {a.reason || a.note || "—"} · {formatWhen(a.createdAt)}
                  </Text>
                  {isAdmin && canBeDecided(a) ? (
                    <View style={styles.actions}>
                      <ActionChip
                        label={tr("Overturn")}
                        tone="ok"
                        disabled={busyId === `apl-${a.id}`}
                        onPress={() =>
                          void runAction(`apl-${a.id}`, `/admin/appeals/${a.id}/decision`, {
                            body: { decision: "overturn" },
                            reasonKey: "decisionReason",
                            confirm: tr("Overturn appeal #{0}?", a.id),
                          })
                        }
                      />
                      <ActionChip
                        label={tr("Uphold")}
                        tone="danger"
                        disabled={busyId === `apl-${a.id}`}
                        onPress={() =>
                          void runAction(`apl-${a.id}`, `/admin/appeals/${a.id}/decision`, {
                            body: { decision: "uphold" },
                            reasonKey: "decisionReason",
                            confirm: tr("Uphold appeal #{0}?", a.id),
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
                  <View style={styles.record}><Avatar name={u.name||u.email||"?"} uri={u.avatar}/><Text style={styles.rowTitle}>{u.name || u.email}</Text></View>
                  <Text style={styles.meta}>
                    {u.email} · {u.country || "—"}
                  </Text>
                  <AccountModerationStatus user={u} />
                  <View style={styles.actions}>
                    {!u.isBanned && !u.isRestricted && <>
                      <ActionChip label={tr("Ban")} tone="danger" disabled={!!busyId || !isAdmin} onPress={() => openUserModeration(u, "ban")} />
                      <ActionChip label={tr("Restrict")} disabled={!!busyId} onPress={() => openUserModeration(u, "restrict")} />
                    </>}
                    {u.isBanned ? (
                      <ActionChip
                        label={tr("Unban")}
                        tone="ok"
                        disabled={busyId === `flg-${u.id}`}
                        onPress={() =>
                          void runAction(`flg-${u.id}`, `/admin/users/${u.id}/unban`, {
                            confirm: tr("Unban {0}?", u.email || u.name),
                          })
                        }
                      />
                    ) : null}
                    {u.isRestricted ? (
                      <ActionChip
                        label={tr("Unrestrict")}
                        disabled={busyId === `flg-${u.id}`}
                        onPress={() =>
                          void runAction(`flg-${u.id}`, `/admin/users/${u.id}/unrestrict`, { confirm: tr("Lift the suspension of {0}?", u.name || u.email) })
                        }
                      />
                    ) : null}
                  </View>
                </View>
              ))
            : null}

          {kind === "broadcast-email" ? (
            <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Compose broadcast email")}</Text>
              <BroadcastEmailCompose
                total={extra?.total}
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
                    Alert.alert(
                      tr("Sent"),
                      res?.mode === "test"
                        ? tr("Test email sent.")
                        : tr("Sent to {0} of {1} people.", res?.sent ?? "?", res?.total ?? "?"),
                    );
                  } catch (e) {
                    Alert.alert(tr("Send failed"), e instanceof Error ? e.message : tr("Try again"));
                  } finally {
                    setBusyId(null);
                  }
                }}
              />
            </View>
          ) : null}

          {kind === "broadcast-sms" ? (
            <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Compose broadcast SMS")}</Text>
              <BroadcastSmsCompose
                total={extra?.total}
                disabled={!isSuperAdmin}
                busy={busyId === "bsms"}
                onSend={async (body) => {
                  setBusyId("bsms");
                  try {
                    const res = await apiRequest<any>("/admin/broadcast-sms", {
                      token,
                      method: "POST",
                      body,
                    });
                    Alert.alert(
                      tr("Sent"),
                      res?.mode === "test"
                        ? tr("Test SMS sent.")
                        : tr("{0} sent, {1} failed.", res?.sent ?? "?", res?.failed ?? 0),
                    );
                  } catch (e) {
                    Alert.alert(tr("Send failed"), e instanceof Error ? e.message : tr("Try again"));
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
                <Text style={styles.statLabel}>{tr("Status")}</Text>
                <Status value={String(extra?.status || "—")}/>
                <Text style={styles.meta}>
                  {tr("{0} people online · {1} live connections", extra?.onlineUsers ?? "—", extra?.activeSockets ?? "—")}
                </Text>
              </View>
              {visibleItems.map((c) => (
                <View key={c.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>
                    {c.label}
                  </Text>
                  <Status value={c.ok ? "ok" : "unavailable"}/>
                  <Text style={styles.meta}>
                    {c.detail || (c.latencyMs != null ? `${c.latencyMs} ms` : "")}
                  </Text>
                </View>
              ))}
            </>
          ) : null}

          {kind === "emergency" ? (
            <>
              <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Confirm phrase")}</Text>
                <Input
                  style={styles.input}
                  value={emergencyConfirm}
                  onChangeText={setEmergencyConfirm}
                  placeholder={tr("Type EMERGENCY")} placeholderTextColor={surface.muted}
                  autoCapitalize="characters"
                />
              </View>
              {visibleItems.map((row) => (
                <View key={row.id} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{tr(row.label)}</Text>
                  <Text style={[styles.meta, row.on && { color: ui.danger, fontWeight: "700" }]}>{tr(row.on ? "Frozen" : "Normal")}</Text>
                  <View style={styles.actions}>
                    <ActionChip
                      label={row.on ? tr("Unfreeze") : tr("Freeze")}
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
                          confirm: `${tr(row.on ? "Unfreeze" : "Freeze")} · ${tr(row.label)}?`,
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
              <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <Input
                  style={styles.input}
                  value={searchQ}
                  onChangeText={setSearchQ}
                  placeholder={tr("Name, email, phone, or ID")}
                  autoCapitalize="none"
                />
                <View style={styles.actions}>
                  <ActionChip
                    label={tr("Search")}
                    tone="ok"
                    disabled={searchQ.trim().length < 2 || busyId === "search"}
                    onPress={() => {
                      void (async () => {
                        setBusyId("search");
                        try {
                          const res = await apiRequest<any>(
                            `/admin/global-search?q=${encodeURIComponent(searchQ.trim())}`,
                            { token: token! },
                          );
                          const results = Array.isArray(res?.results) ? res.results : [];
                          setItems(results.flatMap((hit:{href?:string;bucket:string;id:number})=>{
                            const href=hit.bucket==="orders"?"/admin/orders?orderId="+hit.id:String(hit.href??"");
                            const target=href.split("?")[0];
                            return adminPathAllowed(target,role,can) && (target!=="/admin/music" || enabled) ? [{...hit,href}]:[];
                          }));
                          setNote(null);
                        } catch (e) {
                          Alert.alert(tr("Search failed"), e instanceof Error ? e.message : tr("Try again"));
                        } finally {
                          setBusyId(null);
                        }
                      })();
                    }}
                  />
                </View>
              </View>
              {visibleItems.map((h, i) => (
                <Pressable
                  key={`${h.bucket}-${h.id}-${i}`}
                  style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}
                  onPress={() => {
                    const href = String(h.href || "");
                    if (href.startsWith("/admin/")) router.push(href as any);
                  }}
                >
                  <Text style={styles.meta}>{String(h.bucket || "").toUpperCase()}</Text>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>{h.title}</Text>
                  {h.subtitle ? <Text style={styles.meta}>{h.subtitle}</Text> : null}
                </Pressable>
              ))}
            </>
          ) : null}

          {kind === "mfa" ? (
            <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
              <Text style={[styles.rowTitle, { color: surface.text }]}>
                {extra?.enabled ? tr("MFA enabled") : extra?.enrolled ? tr("MFA enrolled, not enabled") : tr("MFA not enrolled")}
              </Text>
              <Text style={styles.meta}>{tr("Once active, sensitive actions ask for a 6-digit code.")}</Text>
              {!extra?.enabled ? (
                <>
                  <View style={styles.actions}>
                    <ActionChip
                      label={tr("Start enrollment")}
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
                            Alert.alert(tr("Secret ready"), tr("Add the secret to your authenticator app, then enter the 6-digit code."));
                          } catch (e) {
                            Alert.alert(tr("Enroll failed"), e instanceof Error ? e.message : tr("Try again"));
                          } finally {
                            setBusyId(null);
                          }
                        })()
                      }
                    />
                  </View>
                  {extra?.pendingSecret ? (
                    <>
                      <Text style={styles.meta} selectable>{tr("Secret")}: {extra.pendingSecret}</Text>
                      <Input
                        style={styles.input}
                        value={mfaCode}
                        onChangeText={setMfaCode}
                        placeholder={tr("6-digit code")}
                        keyboardType="number-pad"
                      />
                      <ActionChip
                        label={tr("Confirm MFA")}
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
                <Text style={styles.statLabel}>{tr("Pending escrow releases")}</Text>
                <Text style={styles.statValue}>{extra?.pendingEscrowReleases ?? "—"}</Text>
                <Text style={styles.meta}>{tr("Last {0} days. Amounts stay in their own currency.", extra?.days ?? 30)}</Text>
              </View>
              {visibleItems.map((b, i) => (
                <View key={`${b.paymentMethod}-${b.paymentStatus}-${b.currency}-${i}`} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>
                    {b.paymentMethod || "—"} · {ui.tr(b.paymentStatus || "—", String(b.paymentStatus || "—").replace(/_/g, " "))}
                  </Text>
                  <Text style={styles.meta}>
                    {tr("{0} payments", b.count ?? 0)} · {amountText(b.amountSum ?? 0, b.currency || "USD")}
                  </Text>
                </View>
              ))}
            </>
          ) : null}

          {kind === "delivery-live" ? (
            <>
              <View style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                <Text style={[styles.rowTitle, { color: surface.text }]}>{tr("Live ops")}</Text>
                <Text style={styles.meta}>
                  {tr("{0} waiting · {1} in progress", extra?.waiting ?? "—", extra?.inProgress ?? "—")}
                </Text>
              </View>
              {visibleItems.map((d, i) => (
                <View key={d.id ?? i} style={[styles.card, { backgroundColor: surface.card, borderColor: surface.border }]}>
                  <Text style={[styles.rowTitle, { color: surface.text }]}>
                    {ui.tr("delivery")} #{d.id}
                  </Text>
                  <Status value={d.status||"—"}/>
                  <Text style={styles.meta}>
                    {[d.city, d.country].filter(Boolean).join(", ") || "—"}{" · "}{d.driverId || d.driverUserId ? `${tr("Driver")} #${d.driverUserId ?? d.driverId}` : tr("No driver yet")}
                  </Text>
                  {deliveryReviewActions(d)}
                </View>
              ))}
            </>
          ) : null}

          {kind === "generic" ? (
            <Text style={styles.note}>
              {tr("This section is not available in the app yet.")}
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
          kind !== "generic" ? (
            <Blank message={kind==="moderation"?ui.tr("none"):emptyHint||ui.tr("none")}/>
          ) : null}
          {listKinds.has(kind) && !!items.length && !filteredItems.length && (
            <Blank icon="search" message={ui.tr("none")}/>
          )}
          {serverList && extra && pages > 1 ? (
            <View style={styles.pager}>
              <ActionChip label={tr("Previous")} disabled={page <= 1 || !!busyId} onPress={() => setPage(page - 1)} />
              <Text style={{ color: surface.text }}>{page} / {pages}</Text>
              <ActionChip label={tr("Next")} disabled={page >= pages || !!busyId} onPress={() => setPage(page + 1)} />
            </View>
          ) : null}
          {listKinds.has(kind) && filteredItems.length > pageSize ? (
            <View style={styles.actions}>
              <ActionChip label={tr("Previous")} disabled={listPage <= 1} onPress={() => setListPage((p) => Math.max(1, p - 1))} />
              <ActionChip label={tr("Next")} disabled={listPage >= listPageCount} onPress={() => setListPage((p) => Math.min(listPageCount, p + 1))} />
            </View>
          ) : null}
        </ScrollView>
      )}
      {reasonSheet}
      {userModeration && <ControlSheet title={moderationUi[userModeration.action === "ban" ? 0 : 1]} close={() => { if (!busyId) setUserModeration(null); }}>
        <Text style={styles.rowTitle}>{userModeration.name}</Text>
        <Text style={styles.meta}>{moderationUi[2]}</Text>
        <Input style={[styles.input, { color: surface.text }]} accessibilityLabel={tr("Account moderation reason")} placeholder={moderationUi[3]} placeholderTextColor={surface.muted} multiline maxLength={500} value={userModerationReason} onChangeText={setUserModerationReason} editable={!busyId} />
        {userModeration.action === "restrict" && <>
          <Text style={styles.meta}>{moderationUi[4]}</Text>
          <Input style={[styles.input, { color: surface.text }]} accessibilityLabel={tr("Suspension days")} keyboardType="number-pad" maxLength={4} value={userModerationDays} onChangeText={setUserModerationDays} editable={!busyId} />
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
  return <View style={{ gap: 4 }}>
    <Text style={{ color: surface.text, fontWeight: "700" }}>{label}</Text>
    <Text style={{ color: surface.muted }}>{reason || words[3]}</Text>
    {user.isRestricted && user.restrictedUntil ? <Text style={{ color: surface.muted }}>{words[4]}: {formatWhen(user.restrictedUntil)}</Text> : null}
  </View>;
}

function actionText(action: unknown) {
  const text = String(action || "—").replace(/[_.]/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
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
  const tr = useScreenText();
  const { confirm } = useAdminDialogs();
  const [rate, setRate] = useState(String(initialRate ?? ""));
  useEffect(() => {
    if (initialRate != null) setRate(String(initialRate));
  }, [initialRate]);
  return (
    <View style={{ gap: 8 }}>
      <Input
        style={baseStyles.input}
        value={rate}
        onChangeText={setRate}
        placeholder={tr("HTG → USD rate")}
        keyboardType="decimal-pad"
      />
      <ActionChip
        label={busy ? tr("Saving…") : tr("Save rate")}
        tone="ok"
        disabled={busy || !rate.trim()}
        onPress={() => {
          const n = Number(rate);
          if (!Number.isFinite(n) || n <= 0) {
            Alert.alert(tr("Invalid"), tr("Enter a numeric HTG rate."));
            return;
          }
          confirm(tr("Change the rate to 1 HTG = {0} USD?", n), () => void onSave({ rateHtgToUsd: n }));
        }}
      />
    </View>
  );
}

function BroadcastEmailCompose({
  onSend,
  busy,
  disabled,
  total,
}: {
  onSend: (body: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  disabled?: boolean;
  total?: number;
}) {
  const { confirm } = useAdminDialogs();
  const tr = useScreenText();
  const [subject, setSubject] = useState("");
  const [htmlBody, setHtmlBody] = useState("");
  const [testEmail, setTestEmail] = useState("");
  return (
    <View style={{ gap: 8 }}>
      <Input
        style={baseStyles.input}
        value={subject}
        onChangeText={setSubject}
        placeholder={tr("Subject")}
        editable={!disabled}
      />
      <Input
        style={[baseStyles.input, { minHeight: 88, textAlignVertical: "top" }]}
        value={htmlBody}
        onChangeText={setHtmlBody}
        placeholder={tr("HTML / message body")}
        multiline
        editable={!disabled}
      />
      <Input
        style={baseStyles.input}
        value={testEmail}
        onChangeText={setTestEmail}
        placeholder={tr("Optional test email (sends only there)")}
        autoCapitalize="none"
        keyboardType="email-address"
        editable={!disabled}
      />
      <ActionChip
        label={busy ? tr("Sending…") : testEmail.trim() ? tr("Send test email") : tr("Broadcast to all")}
        tone="ok"
        disabled={disabled || busy || !subject.trim() || !htmlBody.trim()}
        onPress={() => {
          const send = () => void onSend({
            subject: subject.trim(),
            htmlBody: htmlBody.trim(),
            ...(testEmail.trim() ? { testEmail: testEmail.trim() } : {}),
          });
          if (testEmail.trim()) send();
          else confirm(tr("Send this email to {0} people? It cannot be undone.", total ?? "—"), send);
        }}
      />
    </View>
  );
}

function BroadcastSmsCompose({
  onSend,
  busy,
  disabled,
  total,
}: {
  onSend: (body: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  disabled?: boolean;
  total?: number;
}) {
  const { confirm } = useAdminDialogs();
  const tr = useScreenText();
  const [message, setMessage] = useState("");
  const [testPhone, setTestPhone] = useState("");
  return (
    <View style={{ gap: 8 }}>
      <Input
        style={[baseStyles.input, { minHeight: 72, textAlignVertical: "top" }]}
        value={message}
        onChangeText={setMessage}
        placeholder={tr("SMS message")}
        multiline
        editable={!disabled}
      />
      <Input
        style={baseStyles.input}
        value={testPhone}
        onChangeText={setTestPhone}
        placeholder={tr("Optional test phone")}
        keyboardType="phone-pad"
        editable={!disabled}
      />
      <ActionChip
        label={busy ? tr("Sending…") : testPhone.trim() ? tr("Send test SMS") : tr("Broadcast SMS")}
        tone="ok"
        disabled={disabled || busy || !message.trim()}
        onPress={() => {
          const send = () => void onSend({
            message: message.trim(),
            ...(testPhone.trim() ? { testPhone: testPhone.trim() } : {}),
          });
          if (testPhone.trim()) send();
          else confirm(tr("Send this SMS to {0} people? It cannot be undone.", total ?? "—"), send);
        }}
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
  banner: { backgroundColor: "#FEF2F2", padding: 10, borderRadius: 10, marginBottom: 10 },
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
  card: {
    backgroundColor: "#fff",
    borderRadius: 15,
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
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 8,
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
