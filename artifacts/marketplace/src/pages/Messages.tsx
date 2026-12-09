import React, { useState, useEffect, useCallback, useMemo, Component, type ReactNode, lazy, Suspense } from "react";
import { useRoute, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  MessageCircle, ArrowLeft, Sun, Moon, Search, SlidersHorizontal,
  PenSquare, Mic, ShoppingBag, Tag, Layers,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  useGetConversations,
  getGetMessagesQueryKey, getGetMessagesQueryOptions, getGetConversationsQueryKey,
} from "@workspace/api-client-react";
import { useAuth } from "@/contexts/auth";
import { useQueryClient } from "@tanstack/react-query";
import { useSocket } from "@/hooks/useSocket";
import { useToast } from "@/hooks/use-toast";
import { PageSkeleton } from "@/components/PageSkeleton";
import {
  type Conversation,
  type ChatTheme,
  THEME_KEY,
  T,
  FLEXA,
} from "./messages/chatTheme";
import { publicDisplayName } from "@/lib/publicDisplayName";
import {
  conversationHeaderAvatarUrl,
  conversationHeaderTitle,
} from "@/lib/conversationDisplay";
import { consumeWholesaleChatReturn, peekWholesaleChatReturn } from "@/lib/wholesaleNavContext";
import { consumeAutopartsChatReturn, peekAutopartsChatReturn } from "@/lib/autopartsNavContext";
import { consumeBeautyChatReturn, peekBeautyChatReturn } from "@/lib/beautyNavContext";
const MessageThread = lazy(() =>
  import("./messages/MessageThread").then((m) => ({ default: m.MessageThread }))
);

type Translate = (key: string, options?: Record<string, unknown>) => string;
type InboxTab = "all" | "buying" | "selling" | "unread";
type SortMode = "latest" | "unread";

function dateParts(iso: string): { date: Date; dayDiff: number; ageMs: number } | null {
  const date = new Date(iso);
  if (isNaN(date.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const messageDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return {
    date,
    dayDiff: Math.max(0, Math.round((today - messageDay) / 86_400_000)),
    ageMs: Math.max(0, now.getTime() - date.getTime()),
  };
}

function localeFor(language: string): string {
  return language.toLowerCase().startsWith("ht") ? "fr-FR" : language;
}

function conversationTime(iso: string | null | undefined, language: string, t: Translate): string {
  if (!iso) return "";
  try {
    const parts = dateParts(iso);
    if (!parts) return "";
    const minutes = Math.floor(parts.ageMs / 60_000);
    if (minutes < 1) return t("messages.timeNow");
    if (parts.dayDiff === 0 && minutes < 60) return t("messages.timeMinutes", { n: minutes });
    if (parts.dayDiff === 0) return t("messages.timeHours", { n: Math.max(1, Math.floor(minutes / 60)) });
    if (parts.dayDiff === 1) return t("messages.timeYesterday");
    if (parts.dayDiff < 7) return t("messages.timeDays", { n: parts.dayDiff });
    return new Intl.DateTimeFormat(localeFor(language), { day: "2-digit", month: "short" }).format(parts.date);
  } catch { return ""; }
}

class ThreadBoundary extends Component<
  { children: ReactNode; convId: number; pageBg: string },
  { hasError: boolean; isRetrying: boolean; retryCount: number }
> {
  private _timer: ReturnType<typeof setTimeout> | null = null;
  constructor(props: { children: ReactNode; convId: number; pageBg: string }) {
    super(props);
    this.state = { hasError: false, isRetrying: false, retryCount: 0 };
  }
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch() {
    const { retryCount } = this.state;
    if (retryCount < 3) {
      this.setState({ isRetrying: true });
      this._timer = setTimeout(() => {
        this.setState({ hasError: false, isRetrying: false, retryCount: retryCount + 1 });
      }, 1200);
    } else {
      this.setState({ isRetrying: false });
    }
  }
  componentDidUpdate(prev: { convId: number }) {
    if (prev.convId !== this.props.convId && this.state.hasError) {
      this.setState({ hasError: false, retryCount: 0, isRetrying: false });
    }
  }
  componentWillUnmount() { if (this._timer) clearTimeout(this._timer); }
  render() {
    if (!this.state.hasError) return this.props.children;

    if (this.state.isRetrying) {
      return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", background: this.props.pageBg }}>
          <div style={{ width: 32, height: 32, borderRadius: "50%", border: `3px solid ${FLEXA.green}`, borderTopColor: "transparent", animation: "eb-spin 0.8s linear infinite" }} />
        </div>
      );
    }

    return (
      <div style={{
        display: "flex", flexDirection: "column", alignItems: "center",
        justifyContent: "center", height: "100%", padding: 32,
        background: this.props.pageBg, textAlign: "center", gap: 14,
      }}>
        <MessageCircle style={{ width: 44, height: 44, color: FLEXA.green, opacity: 0.7 }} />
        <p style={{ color: "#64748B", fontSize: 14, margin: 0, maxWidth: 240, lineHeight: 1.6 }}>
          There was a connection problem. Please try again.
        </p>
        <button
          onClick={() => this.setState({ hasError: false, retryCount: 0, isRetrying: false })}
          style={{
            background: FLEXA.green,
            color: "#fff", border: "none", borderRadius: 10,
            padding: "10px 26px", fontSize: 14, fontWeight: 700, cursor: "pointer",
          }}
        >
          Try again
        </button>
      </div>
    );
  }
}

function localizeConversationPreview(
  preview: string | null | undefined,
  fallback: string,
  t: (key: string, options?: any) => string,
): string {
  if (!preview) return fallback;
  const voiceMatch = preview.match(/^(\S+)\s+(?:Mesaj vwa|Message vocal|Voice message)$/i);
  return voiceMatch ? `${voiceMatch[1]} ${t("messages.voiceMessage")}` : preview;
}

function isVoicePreview(preview: string | null | undefined): boolean {
  if (!preview) return false;
  return /Mesaj vwa|Message vocal|Voice message|🎤/i.test(preview);
}

function avatarHue(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hues = [152, 200, 24, 280, 340, 40];
  return `hsl(${hues[h % hues.length]} 48% 38%)`;
}

function ConvList({
  convs,
  activeId,
  theme,
  onlineMap,
  onSelect,
}: {
  convs: Conversation[];
  activeId?: number;
  theme: (typeof T)[ChatTheme];
  onlineMap: Record<number, boolean>;
  onSelect?: (conversationId: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const c = theme;
  const prefetchMessages = (conversationId: number) => {
    void queryClient.prefetchQuery(getGetMessagesQueryOptions(conversationId, {
      query: { queryKey: getGetMessagesQueryKey(conversationId), staleTime: 15_000 },
      request: { timeoutMs: 6_000 },
    }));
  };

  if (convs.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flex: 1, textAlign: "center", padding: "64px 16px", background: c.listBg }}>
        <MessageCircle style={{ width: 48, height: 48, color: c.emptyIcon, marginBottom: 12 }} />
        <p style={{ fontWeight: 600, color: c.listName, margin: 0 }}>{t("messages.noConversations")}</p>
        <p style={{ fontSize: 14, color: c.emptyText, marginTop: 4 }}>{t("messages.browseListings")}</p>
        <button
          type="button"
          onClick={() => setLocation("/search")}
          style={{
            marginTop: 16, minHeight: 44, padding: "10px 20px", borderRadius: 12,
            background: FLEXA.green, color: "#fff", border: "none", fontWeight: 700, cursor: "pointer",
          }}
        >
          {t("messages.browseListingsCta", { defaultValue: "Browse listings" })}
        </button>
      </div>
    );
  }

  return (
    <div
      className="conversation-list-scroll messages-inbox-list"
      style={{
        overflowY: "auto",
        overflowX: "hidden",
        flex: "1 1 0%",
        minHeight: 0,
        background: c.listBg,
        WebkitOverflowScrolling: "touch",
        touchAction: "pan-y",
        overscrollBehaviorY: "contain",
        /* Clear fixed mobile bottom nav without wasting space on desktop */
        paddingBottom: "max(8px, calc(56px + env(safe-area-inset-bottom, 0px)))",
      }}
    >
      {convs.map(conv => {
        const unread = conv.unreadCount > 0;
        const isSystem = conv.conversationType === "system_notifications";
        const online = !isSystem && !!onlineMap[conv.otherUserId];
        const preview = localizeConversationPreview(conv.lastMessage, conv.listingTitle, t);
        const voice = isVoicePreview(conv.lastMessage);
        const hasProduct = !isSystem && (
          (!!conv.listingId && !!conv.listingTitle)
          || !!conv.sourceLabel
          || !!conv.beautyBusinessId
          || !!conv.autopartsListingId
          || ["wholesale", "restaurant", "beauty", "services", "digital-services", "auto-parts", "autoparts"].includes(
            String((conv as { conversationType?: string }).conversationType || ""),
          )
        );
        const sourceLabel =
          conv.sourceLabel
          || (conv.conversationType === "beauty" || conv.beautyBusinessId != null
            ? (conv.listingTitle || "From Séduire Beauty")
            : conv.conversationType === "autoparts" || conv.autopartsListingId != null
              ? (conv.listingTitle || t("autoparts.fromAutoParts", { defaultValue: "From Auto Parts" }))
              : conv.conversationType === "wholesale"
                ? (conv.listingTitle || "From Flexa Wholesale")
                : conv.conversationType === "services"
                  ? (conv.listingTitle || "From Flexa Services")
                  : hasProduct && conv.conversationType !== "listing"
                    ? conv.listingTitle
                    : null);
        return (
          <div
            key={conv.id}
            role="link"
            tabIndex={0}
            onClick={() => onSelect ? onSelect(conv.id) : setLocation(`/messages/${conv.id}`)}
            onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect ? onSelect(conv.id) : setLocation(`/messages/${conv.id}`);
              }
            }}
            onPointerDown={() => prefetchMessages(conv.id)}
            onMouseEnter={() => prefetchMessages(conv.id)}
            className="messages-inbox-row"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              /* Compact row: ~76px without product, ~92px with product */
              minHeight: sourceLabel ? 88 : 76,
              maxHeight: sourceLabel ? 100 : 88,
              padding: "8px 12px",
              borderBottom: `1px solid ${c.listBorder}`,
              background: activeId === conv.id
                ? c.listItemActive
                : isSystem
                  ? "rgba(4, 77, 44, 0.08)"
                  : unread
                    ? "rgba(4, 77, 44, 0.04)"
                    : c.listBg,
              cursor: "pointer",
              transition: "background 80ms",
            }}
          >
            <div
              style={{ position: "relative", flexShrink: 0 }}
              onClick={e => {
                if (isSystem) return;
                e.preventDefault();
                e.stopPropagation();
                setLocation(`/profile/${conv.otherUserId}`);
              }}
            >
              <Avatar className="h-10 w-10" style={{ cursor: isSystem ? "default" : "pointer" }}>
                <AvatarImage
                  src={conversationHeaderAvatarUrl(conv) ?? undefined}
                  className="object-cover"
                />
                <AvatarFallback style={{
                  background: isSystem ? FLEXA.green : avatarHue(
                    conversationHeaderTitle(conv, publicDisplayName(conv.otherUserName, "?")),
                  ),
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 14,
                }}>
                  {isSystem
                    ? "F"
                    : (conversationHeaderTitle(conv, publicDisplayName(conv.otherUserName, "?"))
                        .charAt(0)
                        .toUpperCase() || "?")}
                </AvatarFallback>
              </Avatar>
              {online && (
                <span style={{
                  position: "absolute", right: -1, bottom: -1,
                  width: 10, height: 10, borderRadius: "50%",
                  background: "#22C55E",
                  border: `2px solid ${c.listBg}`,
                }} />
              )}
            </div>

            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{
                  fontSize: 14, color: c.listName, fontWeight: unread || isSystem ? 700 : 600,
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  display: "inline-flex", alignItems: "center", gap: 4, minWidth: 0,
                }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                    {isSystem
                      ? "System Notifications"
                      : conversationHeaderTitle(
                          conv,
                          publicDisplayName(conv.otherUserName, t("common.user", { defaultValue: "User" })),
                        )}
                  </span>
                  {(isSystem || conv.otherUserIsVerified) && (
                    <span
                      title={isSystem
                        ? "Official Flexa Market"
                        : t("messages.certifiedSeller", { defaultValue: "Verified seller" })}
                      style={{
                        width: 13, height: 13, borderRadius: "50%",
                        background: "#16A34A", color: "#fff",
                        display: "inline-flex", alignItems: "center", justifyContent: "center",
                        fontSize: 8, fontWeight: 800, flexShrink: 0,
                      }}
                    >
                      ✓
                    </span>
                  )}
                </span>
                <span style={{ fontSize: 11, color: c.listTime, flexShrink: 0, lineHeight: 1.2 }}>
                  {conv.lastMessageAt ? conversationTime(conv.lastMessageAt, i18n.language, t) : ""}
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <p style={{
                  fontSize: 13,
                  lineHeight: 1.25,
                  color: unread ? c.listName : c.listSub,
                  fontWeight: unread ? 600 : 400,
                  margin: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  minWidth: 0,
                }}>
                  {voice && <Mic style={{ width: 12, height: 12, flexShrink: 0, color: FLEXA.orange }} />}
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{preview}</span>
                </p>
                {unread ? (
                  <span style={{
                    width: isSystem ? 10 : undefined,
                    minWidth: isSystem ? 10 : 20,
                    height: isSystem ? 10 : 20,
                    padding: isSystem ? 0 : "0 6px",
                    borderRadius: 999,
                    background: FLEXA.green,
                    color: "#fff",
                    fontSize: 11, fontWeight: 800,
                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                    flexShrink: 0,
                  }}>
                    {isSystem ? null : (conv.unreadCount > 99 ? "99+" : conv.unreadCount)}
                  </span>
                ) : (
                  <span style={{ color: "#CBD5E1", fontSize: 18, lineHeight: 1, flexShrink: 0 }}>›</span>
                )}
              </div>

              {sourceLabel && (
                <div style={{
                  display: "inline-flex", alignItems: "center", gap: 3,
                  maxWidth: "100%", fontSize: 11, lineHeight: 1.2,
                  color: FLEXA.greenMid, fontWeight: 600,
                }}>
                  <ShoppingBag style={{ width: 10, height: 10, flexShrink: 0 }} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {sourceLabel}
                  </span>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Messages({ embedded = false, onClose, initialConversationId = null }: {
  embedded?: boolean;
  onClose?: () => void;
  initialConversationId?: number | null;
} = {}) {
  const { user, token, isLoading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const { t } = useTranslation();
  const { toast } = useToast();
  const [, params] = useRoute("/messages/:id");
  const routeConvId = params?.id ? parseInt(params.id, 10) : null;
  const [embeddedConvId, setEmbeddedConvId] = useState<number | null>(initialConversationId);
  useEffect(() => {
    if (embedded) setEmbeddedConvId(initialConversationId);
  }, [embedded, initialConversationId]);
  const convId = embedded ? embeddedConvId : routeConvId;
  const queryClient = useQueryClient();
  const socket = useSocket();

  const [chatTheme, setChatTheme] = useState<ChatTheme>(() => {
    return (localStorage.getItem(THEME_KEY) as ChatTheme) ?? "sunlight";
  });
  const theme = T[chatTheme];

  const [searchQuery, setSearchQuery] = useState("");
  const [inboxTab, setInboxTab] = useState<InboxTab>("all");
  const [sortMode, setSortMode] = useState<SortMode>("latest");
  const [showFilter, setShowFilter] = useState(false);
  const [onlineMap, setOnlineMap] = useState<Record<number, boolean>>({});

  const toggleTheme = useCallback(() => {
    setChatTheme(prev => {
      const next: ChatTheme = prev === "sunlight" ? "night" : "sunlight";
      localStorage.setItem(THEME_KEY, next);
      return next;
    });
  }, []);

  const {
    data: convs,
    isPending: conversationsPending,
    isError: conversationsError,
    refetch: refetchConversations,
  } = useGetConversations({
    query: {
      enabled: !!user && !authLoading,
      queryKey: getGetConversationsQueryKey(),
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      refetchOnMount: true,
      refetchOnWindowFocus: true,
      retry: 0,
    },
    request: { timeoutMs: 6_000 },
  });

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
        if (convId) queryClient.invalidateQueries({ queryKey: getGetMessagesQueryKey(convId) });
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [queryClient, convId]);

  useEffect(() => {
    return socket.onNewMessage(() => {
      queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
    });
  }, [socket, queryClient]);

  useEffect(() => {
    if (authLoading || user) return;
    // Soft-gate: keep next so login returns to inbox / deep-linked thread
    const next = window.location.pathname + window.location.search;
    setLocation(`/auth/login?next=${encodeURIComponent(next.startsWith("/") ? next : "/messages")}`);
  }, [authLoading, user, setLocation]);

  const allConvs = (convs as Conversation[] | undefined) ?? [];

  // Real presence dots for inbox — only when the presence API responds.
  useEffect(() => {
    if (!token || allConvs.length === 0) return;
    let cancelled = false;
    const ids = Array.from(new Set(allConvs.map(c => c.otherUserId))).slice(0, 40);
    (async () => {
      const entries = await Promise.all(ids.map(async (id) => {
        try {
          const res = await fetch(`/api/users/${id}/presence`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) return [id, false] as const;
          const data = await res.json() as { isOnline?: boolean };
          return [id, !!data.isOnline] as const;
        } catch {
          return [id, false] as const;
        }
      }));
      if (cancelled) return;
      const next: Record<number, boolean> = {};
      for (const [id, online] of entries) next[id] = online;
      setOnlineMap(next);
    })();
    return () => { cancelled = true; };
  }, [token, allConvs.map(c => c.otherUserId).join(",")]);

  const inboxStats = useMemo(() => {
    const unread = allConvs.reduce((sum, c) => sum + (c.unreadCount > 0 ? c.unreadCount : 0), 0);
    const buying = allConvs.filter(c => c.myRole === "buyer").length;
    const selling = allConvs.filter(c => c.myRole === "seller").length;
    return {
      unread,
      threads: allConvs.length,
      buying,
      selling,
      unreadThreads: allConvs.filter(c => c.unreadCount > 0).length,
    };
  }, [allConvs]);

  const filteredConvs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = allConvs.filter(conv => {
      if (inboxTab === "buying" && conv.myRole !== "buyer") return false;
      if (inboxTab === "selling" && conv.myRole !== "seller") return false;
      if (inboxTab === "unread" && !(conv.unreadCount > 0)) return false;
      if (!q) return true;
      const hay = [
        conv.otherUserName,
        conv.listingTitle,
        conv.lastMessage ?? "",
      ].join(" ").toLowerCase();
      return hay.includes(q);
    });

    list = [...list].sort((a, b) => {
      if (sortMode === "unread") {
        if ((b.unreadCount > 0) !== (a.unreadCount > 0)) {
          return (b.unreadCount > 0 ? 1 : 0) - (a.unreadCount > 0 ? 1 : 0);
        }
      }
      const aTime = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const bTime = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return bTime - aTime;
    });
    return list;
  }, [allConvs, searchQuery, inboxTab, sortMode]);

  const c = theme;

  const startNewMessage = () => {
    toast({
      title: t("messages.newMessageHintTitle", { defaultValue: "Start a conversation" }),
      description: t("messages.newMessageHintBody", {
        defaultValue: "Open a listing and tap Message seller to start chatting.",
      }),
    });
    setLocation("/search");
  };

  const roleTabs: { id: Exclude<InboxTab, "unread">; label: string }[] = [
    { id: "all", label: t("messages.tabAll", { defaultValue: "All" }) },
    { id: "buying", label: t("messages.tabBuying", { defaultValue: "Buying" }) },
    { id: "selling", label: t("messages.tabSelling", { defaultValue: "Selling" }) },
  ];

  const statChips: {
    id: InboxTab | "threads";
    label: string;
    value: number;
    icon: "message-circle" | "layers" | "cart" | "tag";
    active: boolean;
    onClick?: () => void;
  }[] = [
    {
      id: "unread",
      label: t("messages.statUnread", { defaultValue: "Unread" }),
      value: inboxStats.unread,
      icon: "message-circle",
      active: inboxTab === "unread",
      onClick: () => setInboxTab(inboxTab === "unread" ? "all" : "unread"),
    },
    {
      id: "threads",
      label: t("messages.statThreads", { defaultValue: "Threads" }),
      value: inboxStats.threads,
      icon: "layers",
      active: false,
      onClick: () => setInboxTab("all"),
    },
    {
      id: "buying",
      label: t("messages.tabBuying", { defaultValue: "Buying" }),
      value: inboxStats.buying,
      icon: "cart",
      active: inboxTab === "buying",
      onClick: () => setInboxTab("buying"),
    },
    {
      id: "selling",
      label: t("messages.tabSelling", { defaultValue: "Selling" }),
      value: inboxStats.selling,
      icon: "tag",
      active: inboxTab === "selling",
      onClick: () => setInboxTab("selling"),
    },
  ];

  return (
    <div
      style={{ display: "flex", height: "100%", minHeight: 0, background: c.pageBg }}
      className="messages-inbox-root md:max-w-5xl md:mx-auto md:border-x md:border-border"
    >

      {/* Conversation list */}
      <div
        style={{
          borderRight: `1px solid ${c.listBorder}`,
          flexDirection: "column", minHeight: 0, background: c.listBg,
          flex: "1 1 auto",
        }}
        className={`w-full md:w-[360px] lg:w-[380px] ${convId ? "hidden md:flex" : "flex"}`}
      >
        {/* Premium inbox hero — matches Messages redesign */}
        <div
          className="messages-inbox-hero"
          style={{
            flexShrink: 0,
            background: `linear-gradient(165deg, ${FLEXA.green} 0%, ${FLEXA.greenDeep} 100%)`,
            color: "#fff",
            padding: embedded ? "12px 14px 14px" : "10px 14px 14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
            {embedded ? (
              <button
                type="button"
                onClick={() => onClose?.()}
                aria-label={t("messages.back")}
                style={{
                  width: 36, height: 36, borderRadius: 10, flexShrink: 0,
                  background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.2)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "#fff", cursor: "pointer",
                }}
              >
                <ArrowLeft style={{ width: 17, height: 17 }} />
              </button>
            ) : null}
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1 style={{
                margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.15,
              }}>
                {t("messages.title", { defaultValue: "Messages" })}
              </h1>
              <p style={{
                margin: "4px 0 0", fontSize: 13, fontWeight: 500, color: "rgba(255,255,255,0.82)",
              }}>
                {t("messages.subtitle", { defaultValue: "Chat with buyers & sellers." })}
              </p>
            </div>
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={chatTheme === "night" ? t("messages.sunlightMode") : t("messages.nightMode")}
                style={{
                  width: 36, height: 36, borderRadius: 10,
                  background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.18)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", color: "#fff",
                }}
              >
                {chatTheme === "night"
                  ? <Sun style={{ width: 15, height: 15, color: "#FCD34D" }} />
                  : <Moon style={{ width: 15, height: 15 }} />}
              </button>
              <button
                type="button"
                onClick={startNewMessage}
                aria-label={t("messages.newMessage", { defaultValue: "New message" })}
                style={{
                  width: 36, height: 36, borderRadius: 10,
                  background: FLEXA.orange, border: "none",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", color: "#fff",
                }}
              >
                <PenSquare style={{ width: 15, height: 15 }} />
              </button>
            </div>
          </div>

          <div style={{
            display: "flex", alignItems: "center", gap: 8,
            height: 44, padding: "0 12px", borderRadius: 12,
            background: "#fff", color: "#0F172A",
          }}>
            <Search style={{ width: 16, height: 16, color: "#94A3B8", flexShrink: 0 }} />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t("messages.searchPlaceholder", {
                defaultValue: "Search by name, product or message...",
              })}
              style={{
                flex: 1, minWidth: 0, border: "none", outline: "none",
                background: "transparent", fontSize: 14, color: "#0F172A", height: 40,
              }}
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t("common.clear", { defaultValue: "Clear" })}
                style={{
                  border: "none", background: "#E2E8F0", width: 22, height: 22,
                  borderRadius: 999, cursor: "pointer", color: "#64748B", fontSize: 12, fontWeight: 700,
                }}
              >
                ×
              </button>
            ) : null}
          </div>

          <div
            style={{
              display: "flex", gap: 8, marginTop: 12, overflowX: "auto",
              WebkitOverflowScrolling: "touch", scrollbarWidth: "none",
            }}
          >
            {statChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onClick}
                style={{
                  flexShrink: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  height: 34,
                  padding: "0 12px",
                  borderRadius: 999,
                  border: chip.active ? "1px solid rgba(255,255,255,0.95)" : "1px solid rgba(255,255,255,0.28)",
                  background: chip.active ? "rgba(255,255,255,0.18)" : "transparent",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {chip.icon === "message-circle" ? <MessageCircle style={{ width: 13, height: 13 }} /> : null}
                {chip.icon === "layers" ? <Layers style={{ width: 13, height: 13 }} /> : null}
                {chip.icon === "cart" ? <ShoppingBag style={{ width: 13, height: 13 }} /> : null}
                {chip.icon === "tag" ? <Tag style={{ width: 13, height: 13 }} /> : null}
                <span>{chip.value} {chip.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Role tabs + sort */}
        <div style={{ padding: "10px 12px 8px", flexShrink: 0, position: "relative", background: c.listBg }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div
              className="messages-inbox-tabs"
              style={{
                display: "flex", flex: 1, gap: 8, overflowX: "auto",
                WebkitOverflowScrolling: "touch", scrollbarWidth: "none",
              }}
            >
              {roleTabs.map((tab) => {
                const isOn = inboxTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInboxTab(tab.id)}
                    style={{
                      flexShrink: 0,
                      height: 34,
                      padding: "0 16px",
                      borderRadius: 999,
                      border: isOn ? "none" : `1px solid ${c.listBorder}`,
                      background: isOn ? FLEXA.green : c.listBg,
                      color: isOn ? "#fff" : c.listName,
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowFilter(v => !v)}
              aria-expanded={showFilter}
              aria-label={t("messages.filter", { defaultValue: "Filter" })}
              style={{
                width: 36, height: 36, borderRadius: 999, flexShrink: 0,
                border: `1px solid ${showFilter ? FLEXA.green : c.listBorder}`,
                background: showFilter ? "rgba(4,77,44,0.08)" : c.listBg,
                color: FLEXA.green, cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              <SlidersHorizontal style={{ width: 15, height: 15 }} />
            </button>
          </div>

          {showFilter && (
            <div
              role="menu"
              style={{
                position: "absolute", right: 12, top: 52, zIndex: 20,
                width: 220, borderRadius: 12,
                border: `1px solid ${c.listBorder}`, background: c.listBg,
                boxShadow: "0 10px 30px rgba(15,23,42,0.12)",
                padding: 6,
              }}
            >
              {([
                ["latest", t("messages.sortLatest", { defaultValue: "Latest activity" })],
                ["unread", t("messages.sortUnreadFirst", { defaultValue: "Unread first" })],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  role="menuitem"
                  onClick={() => { setSortMode(mode); setShowFilter(false); }}
                  style={{
                    width: "100%", textAlign: "left", padding: "9px 11px",
                    borderRadius: 8, border: "none", cursor: "pointer",
                    background: sortMode === mode ? "rgba(4,77,44,0.08)" : "transparent",
                    color: c.listName, fontWeight: sortMode === mode ? 700 : 500, fontSize: 13,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {(!user || authLoading || (conversationsPending && !convs)) ? (
          <div role="status" style={{ padding: "64px 16px", textAlign: "center", color: c.emptyText }}>
            {t("messages.loading")}
          </div>
        ) : conversationsError && !convs ? (
          <div role="alert" style={{ padding: "64px 16px", textAlign: "center", color: c.emptyText }}>
            <p>{t("messages.connectionProblem")}</p>
            <button
              type="button"
              onClick={() => void refetchConversations()}
              style={{ minHeight: 44, padding: "8px 20px", borderRadius: 8, color: c.listName, border: `1px solid ${c.listBorder}`, background: c.listBg }}
            >
              {t("messages.retry")}
            </button>
          </div>
        ) : (
          <ConvList
            convs={filteredConvs}
            activeId={convId ?? undefined}
            theme={theme}
            onlineMap={onlineMap}
            onSelect={embedded ? setEmbeddedConvId : undefined}
          />
        )}
      </div>

      {/* Thread pane */}
      <div
        style={{ flex: 1, flexDirection: "column", minHeight: 0 }}
        className={convId ? "flex" : "hidden md:flex"}
      >
        {convId ? (
          <ThreadBoundary convId={convId} pageBg={theme.pageBg}>
            <Suspense fallback={<PageSkeleton />}>
              <MessageThread
                convId={convId}
                theme={theme}
                onToggleTheme={toggleTheme}
                onBack={
                  embedded
                    ? () => setEmbeddedConvId(null)
                    : peekBeautyChatReturn() || peekAutopartsChatReturn() || peekWholesaleChatReturn()
                      ? () => {
                          const beautyReturn = consumeBeautyChatReturn();
                          if (beautyReturn) {
                            setLocation(beautyReturn);
                            return;
                          }
                          const autopartsReturn = consumeAutopartsChatReturn();
                          const wholesaleReturn = consumeWholesaleChatReturn();
                          setLocation(autopartsReturn || wholesaleReturn || "/messages");
                        }
                      : undefined
                }
              />
            </Suspense>
          </ThreadBoundary>
        ) : (
          <div style={{
            display: "flex", flexDirection: "column", alignItems: "center",
            justifyContent: "center", height: "100%", textAlign: "center",
            padding: "0 32px", background: c.pageBg,
          }}>
            <MessageCircle style={{ width: 64, height: 64, color: c.emptyIcon, marginBottom: 16 }} />
            <p style={{ fontSize: 18, fontWeight: 700, color: c.listName, margin: 0 }}>
              {t("messages.selectConversation")}
            </p>
            <p style={{ fontSize: 14, color: c.emptyText, marginTop: 6 }}>
              {t("messages.chooseConversation")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
