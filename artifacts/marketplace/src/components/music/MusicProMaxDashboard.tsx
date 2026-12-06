/**
 * Flexa Music Web — Pro Max 2027 desktop shell.
 * Uses existing musicStore + music APIs only (no duplicate audio engine).
 * Free-launch: no Premium / Upgrade CTAs.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Album,
  ChevronRight,
  Clock3,
  Compass,
  Download,
  Heart,
  History,
  Home,
  ListMusic,
  Mic2,
  MoreHorizontal,
  Music2,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Search,
  TrendingUp,
  Upload,
  User,
  Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  getMusicState,
  musicToggleShuffle,
  subscribeMusicState,
} from "@/lib/musicStore";
import { MUSIC_RECENTLY_PLAYED_KEY } from "@/lib/musicTheme";
import MusicDockPlayer from "./MusicDockPlayer";
import "./music-pro-max-2027.css";
import type { MusicHomeTrack, MusicPlaylistCard } from "./MusicHome";

export type MusicNavId =
  | "home"
  | "explore"
  | "trending"
  | "charts"
  | "playlists"
  | "artists"
  | "albums"
  | "liked"
  | "my-playlists"
  | "downloads"
  | "history";

type Props = {
  tracks: MusicHomeTrack[];
  forYou: MusicHomeTrack[];
  playlists: MusicPlaylistCard[];
  liked: Set<number>;
  user: any;
  search: string;
  searchLoading?: boolean;
  onSearchChange: (q: string) => void;
  onPlay: (t: MusicHomeTrack, q: MusicHomeTrack[], i: number) => void;
  onToggleLike: (id: number) => void;
  onUpload: () => void;
  onOpenPlaylist: (id: number) => void;
  onPlayPlaylist: (id: number) => void;
  onExpandPlayer: () => void;
  onArtistClick: (artist: string) => void;
  setLocation: (path: string) => void;
  /** Optional mobile pane rendered under md breakpoint */
  mobilePane?: React.ReactNode;
};

function readRecentIds(): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(MUSIC_RECENTLY_PLAYED_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x) => Number.isFinite(x)).slice(0, 40) : [];
  } catch {
    return [];
  }
}

function CoverFallback({ title }: { title: string }) {
  return (
    <div className="flex h-full w-full items-center justify-center bg-[#222] text-lg font-black text-white/70">
      {(title?.[0] || "♪").toUpperCase()}
    </div>
  );
}

function fmtDur(sec?: number | null) {
  const s = Number(sec || 0);
  if (!s) return "—";
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export default function MusicProMaxDashboard({
  tracks,
  forYou,
  playlists,
  liked,
  user,
  search,
  searchLoading,
  onSearchChange,
  onPlay,
  onToggleLike,
  onUpload,
  onOpenPlaylist,
  onPlayPlaylist,
  onExpandPlayer,
  onArtistClick,
  setLocation,
  mobilePane,
}: Props) {
  const { t } = useTranslation();
  const [nav, setNav] = useState<MusicNavId>("home");
  const [collapsed, setCollapsed] = useState(false);
  const [railHidden, setRailHidden] = useState(false);
  const [railTab, setRailTab] = useState<"queue" | "lyrics" | "similar">("queue");
  const [heroIdx, setHeroIdx] = useState(0);
  const [, tick] = useState(0);

  useEffect(() => subscribeMusicState(() => tick((n) => n + 1)), []);
  const store = getMusicState();

  const featured = useMemo(() => {
    const feats = tracks.filter((x) => x.is_featured);
    return feats.length ? feats : tracks.slice(0, 8);
  }, [tracks]);
  const hero = featured[heroIdx % Math.max(featured.length, 1)] ?? null;

  const recent = useMemo(() => {
    const ids = readRecentIds();
    const map = new Map(tracks.map((tr) => [tr.id, tr]));
    const fromIds = ids.map((id) => map.get(id)).filter(Boolean) as MusicHomeTrack[];
    return fromIds.length ? fromIds.slice(0, 12) : tracks.slice(0, 12);
  }, [tracks]);

  const newReleases = useMemo(() => {
    return [...tracks]
      .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
      .slice(0, 8);
  }, [tracks]);

  const topArtists = useMemo(() => {
    const m = new Map<string, { name: string; cover: string | null; tracks: MusicHomeTrack[]; plays: number }>();
    for (const tr of tracks) {
      const name = (tr.artist || "").trim();
      if (!name) continue;
      const cur = m.get(name) || { name, cover: tr.cover_url, tracks: [], plays: 0 };
      cur.tracks.push(tr);
      cur.plays += Number(tr.play_count || 0);
      if (!cur.cover && tr.cover_url) cur.cover = tr.cover_url;
      m.set(name, cur);
    }
    return [...m.values()].sort((a, b) => b.plays - a.plays || b.tracks.length - a.tracks.length).slice(0, 10);
  }, [tracks]);

  const trendingPlaylists = playlists.slice(0, 10);
  const trendingTracks = useMemo(
    () => [...tracks].sort((a, b) => Number(b.play_count || 0) - Number(a.play_count || 0)).slice(0, 10),
    [tracks],
  );
  const madeForYou = forYou.length ? forYou : recent;

  const queue = store.queue.length ? store.queue : tracks.slice(0, 20);
  const similar = useMemo(() => {
    const genre = store.track?.genre || hero?.genre;
    if (!genre) return tracks.filter((tr) => tr.id !== store.track?.id).slice(0, 12);
    return tracks.filter((tr) => tr.genre === genre && tr.id !== store.track?.id).slice(0, 12);
  }, [tracks, store.track, hero]);

  const mainNav: { id: MusicNavId; icon: typeof Home; label: string }[] = [
    { id: "home", icon: Home, label: t("music.home", { defaultValue: "Home" }) },
    { id: "explore", icon: Compass, label: t("music.explore", { defaultValue: "Explore" }) },
    { id: "trending", icon: TrendingUp, label: t("music.trending", { defaultValue: "Trending" }) },
    { id: "charts", icon: ListMusic, label: t("music.charts", { defaultValue: "Charts" }) },
    { id: "playlists", icon: Album, label: t("music.playlists", { defaultValue: "Playlists" }) },
    { id: "artists", icon: Users, label: t("music.artists", { defaultValue: "Artists" }) },
    { id: "albums", icon: Album, label: t("music.albums", { defaultValue: "Albums" }) },
  ];

  const libNav: { id: MusicNavId; icon: typeof Heart; label: string }[] = [
    { id: "liked", icon: Heart, label: t("music.likedSongs", { defaultValue: "Liked Songs" }) },
    { id: "my-playlists", icon: Music2, label: t("music.myPlaylists", { defaultValue: "My Playlists" }) },
    { id: "downloads", icon: Download, label: t("music.downloads", { defaultValue: "Downloads" }) },
    { id: "history", icon: History, label: t("music.history", { defaultValue: "History" }) },
  ];

  const playHero = () => {
    if (!hero) return;
    const q = featured.length ? featured : tracks;
    const i = Math.max(0, q.findIndex((x) => x.id === hero.id));
    onPlay(hero, q, i);
  };

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [] as MusicHomeTrack[];
    return tracks.filter(
      (tr) =>
        tr.title.toLowerCase().includes(q) ||
        (tr.artist || "").toLowerCase().includes(q) ||
        (tr.album || "").toLowerCase().includes(q) ||
        (tr.genre || "").toLowerCase().includes(q),
    );
  }, [tracks, search]);

  const likedTracks = tracks.filter((tr) => liked.has(tr.id));

  const renderTrackList = (list: MusicHomeTrack[], empty: string) => {
    if (!list.length) return <div className="fm27-empty">{empty}</div>;
    return (
      <div>
        {list.map((tr, i) => {
          const active = store.track?.id === tr.id;
          return (
            <div
              key={tr.id}
              className={`fm27-track-row ${active ? "is-active" : ""}`}
              role="button"
              tabIndex={0}
              onClick={() => onPlay(tr, list, i)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") onPlay(tr, list, i);
              }}
            >
              <span className="text-xs text-white/40 tabular-nums w-6 text-center">
                {active && store.playing ? (
                  <span className="fm27-eq" aria-hidden>
                    <span /><span /><span />
                  </span>
                ) : (
                  i + 1
                )}
              </span>
              {tr.cover_url ? <img src={tr.cover_url} alt="" /> : <div style={{ width: 48, height: 48, borderRadius: 8, background: "#222" }} />}
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{tr.title}</div>
                <div className="text-xs text-white/50 truncate">{tr.artist}</div>
              </div>
              <span className="text-xs text-white/45 tabular-nums">{fmtDur(tr.duration_seconds)}</span>
              <button
                type="button"
                aria-label={t("music.favorite")}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLike(tr.id);
                }}
                style={{ background: "transparent", border: 0 }}
              >
                <Heart size={16} className={liked.has(tr.id) ? "text-[#1ED760] fill-[#1ED760]" : "text-white/45"} />
              </button>
              <button type="button" style={{ background: "transparent", border: 0, color: "rgba(255,255,255,0.35)" }} aria-label={t("music.more")}>
                <MoreHorizontal size={16} />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  const mainContent = () => {
    if (search.trim()) {
      return (
        <section className="fm27-section" data-testid="music-search-results">
          <div className="fm27-section-head">
            <h2>
              {searchLoading
                ? t("music.searching", { defaultValue: "Searching…" })
                : t("music.searchResults", {
                    defaultValue: `${searchResults.length} results`,
                    n: searchResults.length,
                    q: search,
                  })}
            </h2>
          </div>
          {renderTrackList(searchResults, t("music.noResults", { defaultValue: "No results" }))}
        </section>
      );
    }

    if (nav === "liked") {
      return (
        <section className="fm27-section">
          <div className="fm27-section-head"><h2>{t("music.likedSongs")}</h2></div>
          {renderTrackList(likedTracks, t("music.noTracksYet", { defaultValue: "No liked songs yet" }))}
        </section>
      );
    }

    if (nav === "history") {
      return (
        <section className="fm27-section">
          <div className="fm27-section-head"><h2>{t("music.history", { defaultValue: "History" })}</h2></div>
          {renderTrackList(recent, t("music.noTracksYet", { defaultValue: "No recent plays" }))}
        </section>
      );
    }

    if (nav === "playlists" || nav === "my-playlists") {
      return (
        <section className="fm27-section">
          <div className="fm27-section-head"><h2>{t("music.playlists", { defaultValue: "Playlists" })}</h2></div>
          <div className="fm27-rail-h">
            {playlists.map((p) => (
              <button key={p.id} type="button" className="fm27-card" onClick={() => onOpenPlaylist(p.id)}>
                <div className="fm27-card-art">
                  {p.cover_url ? <img src={p.cover_url} alt="" /> : <CoverFallback title={p.title} />}
                  <span
                    className="fm27-card-play"
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayPlaylist(p.id);
                    }}
                  >
                    <Play size={16} fill="currentColor" />
                  </span>
                </div>
                <div className="fm27-card-title">{p.title}</div>
                <div className="fm27-card-sub">
                  {t("music.trackCount", { defaultValue: `${p.track_count} songs`, count: p.track_count })}
                </div>
              </button>
            ))}
          </div>
        </section>
      );
    }

    if (nav === "artists") {
      return (
        <section className="fm27-section">
          <div className="fm27-section-head"><h2>{t("music.artists", { defaultValue: "Artists" })}</h2></div>
          <div className="fm27-artists" style={{ gridAutoFlow: "row", gridTemplateColumns: "repeat(auto-fill,minmax(110px,1fr))", display: "grid" }}>
            {topArtists.map((a) => (
              <button key={a.name} type="button" className="fm27-artist" onClick={() => onArtistClick(a.name)}>
                {a.cover ? <img src={a.cover} alt="" /> : <div className="fm27-artist-fb" />}
                <span>{a.name}</span>
              </button>
            ))}
          </div>
        </section>
      );
    }

    if (nav === "explore" || nav === "trending" || nav === "charts" || nav === "albums" || nav === "downloads") {
      const list =
        nav === "trending" || nav === "charts"
          ? [...tracks].sort((a, b) => Number(b.play_count || 0) - Number(a.play_count || 0)).slice(0, 40)
          : tracks.slice(0, 40);
      return (
        <section className="fm27-section">
          <div className="fm27-section-head">
            <h2>
              {nav === "explore"
                ? t("music.explore", { defaultValue: "Explore" })
                : nav === "trending"
                  ? t("music.trending")
                  : nav === "charts"
                    ? t("music.charts")
                    : nav === "albums"
                      ? t("music.albums")
                      : t("music.downloads", { defaultValue: "Downloads" })}
            </h2>
          </div>
          {nav === "downloads" ? (
            <div className="fm27-empty">{t("music.comingSoon", { defaultValue: "Coming soon" })}</div>
          ) : (
            renderTrackList(list, t("music.noTracksYet", { defaultValue: "No tracks yet" }))
          )}
        </section>
      );
    }

    // HOME
    return (
      <>
        {hero && (
          <section className="fm27-hero" data-testid="music-featured-track">
            {hero.cover_url ? <img className="fm27-hero-bg" src={hero.cover_url} alt="" /> : null}
            <div className="fm27-hero-scrim" />
            <div className="fm27-hero-body">
              <span className="fm27-pill">{t("music.featured", { defaultValue: "New release" })}</span>
              <h1>{hero.artist || hero.title}</h1>
              <p className="fm27-sub">{hero.title}</p>
              <p className="fm27-desc">
                {hero.genre
                  ? t("music.heroGenreLine", {
                      defaultValue: `Fresh ${hero.genre} for you`,
                      genre: hero.genre,
                    })
                  : t("music.forYouDesc", { defaultValue: "Your tastes, popular picks and new arrivals" })}
              </p>
              <div className="fm27-hero-actions">
                <button type="button" className="fm27-btn-green" onClick={playHero} data-testid="music-featured-play">
                  <Play size={16} fill="currentColor" />
                  {t("music.play", { defaultValue: "Play Now" })}
                </button>
                <button
                  type="button"
                  className="fm27-btn-ghost"
                  onClick={() => onToggleLike(hero.id)}
                  data-testid="music-featured-favorite"
                >
                  <Plus size={16} />
                  {t("music.addToFavorites", { defaultValue: "Add to Library" })}
                </button>
              </div>
              {featured.length > 1 && (
                <div className="flex gap-1.5 mt-5">
                  {featured.slice(0, 8).map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`Hero ${i + 1}`}
                      onClick={() => setHeroIdx(i)}
                      style={{
                        width: i === heroIdx % featured.length ? 18 : 7,
                        height: 7,
                        borderRadius: 99,
                        border: 0,
                        background: i === heroIdx % featured.length ? "#1ED760" : "rgba(255,255,255,0.35)",
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        <section className="fm27-section" data-testid="music-for-you">
          <div className="fm27-section-head">
            <h2>{t("music.forYou", { defaultValue: "Made For You" })}</h2>
            <button type="button" className="fm27-see-all" onClick={() => setNav("explore")}>
              {t("music.seeAll")} <ChevronRight size={14} />
            </button>
          </div>
          <div className="fm27-rail-h">
            {madeForYou.slice(0, 10).map((tr, i) => (
              <button key={tr.id} type="button" className="fm27-card" onClick={() => onPlay(tr, madeForYou, i)}>
                <div className="fm27-card-art">
                  {tr.cover_url ? <img src={tr.cover_url} alt="" /> : <CoverFallback title={tr.title} />}
                  <span className="fm27-card-play"><Play size={16} fill="currentColor" /></span>
                </div>
                <div className="fm27-card-title">{tr.title}</div>
                <div className="fm27-card-sub">{tr.artist}</div>
              </button>
            ))}
          </div>
        </section>

        <section className="fm27-section">
          <div className="fm27-section-head">
            <h2>{t("music.trending")}</h2>
            <button type="button" className="fm27-see-all" onClick={() => setNav("playlists")}>
              {t("music.seeAll")} <ChevronRight size={14} />
            </button>
          </div>
          <div className="fm27-rail-h">
            {trendingPlaylists.length
              ? trendingPlaylists.map((p) => (
                  <button key={p.id} type="button" className="fm27-card" onClick={() => onOpenPlaylist(p.id)}>
                    <div className="fm27-card-art">
                      {p.cover_url ? <img src={p.cover_url} alt="" /> : <CoverFallback title={p.title} />}
                      <span
                        className="fm27-card-play"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayPlaylist(p.id);
                        }}
                      >
                        <Play size={16} fill="currentColor" />
                      </span>
                    </div>
                    <div className="fm27-card-title">{p.title}</div>
                    <div className="fm27-card-sub">
                      {t("music.playlistMeta", {
                        defaultValue: `Playlist • ${p.track_count} Songs`,
                        count: p.track_count,
                      })}
                    </div>
                  </button>
                ))
              : trendingTracks.map((tr, i) => (
                  <button key={tr.id} type="button" className="fm27-card" onClick={() => onPlay(tr, trendingTracks, i)}>
                    <div className="fm27-card-art">
                      {tr.cover_url ? <img src={tr.cover_url} alt="" /> : <CoverFallback title={tr.title} />}
                      <span className="fm27-card-play"><Play size={16} fill="currentColor" /></span>
                    </div>
                    <div className="fm27-card-title">{tr.title}</div>
                    <div className="fm27-card-sub">{tr.artist}</div>
                  </button>
                ))}
            {!trendingPlaylists.length && !trendingTracks.length && (
              <div className="fm27-empty">{t("music.noTracksYet", { defaultValue: "No tracks yet" })}</div>
            )}
          </div>
        </section>

        <div className="fm27-split">
          <section className="fm27-section">
            <div className="fm27-section-head">
              <h2>{t("music.newReleases", { defaultValue: "New Releases" })}</h2>
            </div>
            {renderTrackList(newReleases, t("music.noTracksYet", { defaultValue: "No releases yet" }))}
          </section>
          <section className="fm27-section">
            <div className="fm27-section-head">
              <h2>{t("music.topArtists", { defaultValue: "Top Artists" })}</h2>
              <button type="button" className="fm27-see-all" onClick={() => setNav("artists")}>
                {t("music.seeAll")} <ChevronRight size={14} />
              </button>
            </div>
            <div className="fm27-artists">
              {topArtists.map((a) => (
                <button key={a.name} type="button" className="fm27-artist" onClick={() => onArtistClick(a.name)}>
                  {a.cover ? <img src={a.cover} alt="" /> : <div className="fm27-artist-fb" />}
                  <span>{a.name.split(" ")[0]}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <section className="fm27-section">
          <div className="fm27-section-head">
            <h2>{t("music.recentlyPlayed", { defaultValue: "Recently Played" })}</h2>
          </div>
          <div className="fm27-rail-h">
            {recent.slice(0, 10).map((tr, i) => (
              <button key={`r-${tr.id}`} type="button" className="fm27-card" onClick={() => onPlay(tr, recent, i)}>
                <div className="fm27-card-art">
                  {tr.cover_url ? <img src={tr.cover_url} alt="" /> : <CoverFallback title={tr.title} />}
                  <span className="fm27-card-play"><Play size={16} fill="currentColor" /></span>
                </div>
                <div className="fm27-card-title">{tr.title}</div>
                <div className="fm27-card-sub">{tr.artist}</div>
              </button>
            ))}
          </div>
        </section>
      </>
    );
  };

  return (
    <div className="relative flex flex-col flex-1 min-h-0 h-full w-full overflow-hidden">
      <div className="fm27-mobile-only">{mobilePane}</div>
      <div
        className={`fm27-root fm27-desktop-only ${collapsed ? "is-collapsed" : ""} ${railHidden ? "is-rail-hidden" : ""}`}
        data-testid="music-pro-max-dashboard"
      >
        <header className="fm27-topbar">
          <button
            type="button"
            className="fm27-icon-btn"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <div className="fm27-brand">
            <span className="fm27-brand-mark"><Mic2 size={18} /></span>
            <span>Flexa Music</span>
          </div>
          <label className="fm27-search">
            <Search size={16} className="text-white/40" />
            <input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t("music.searchPlaceholder", {
                defaultValue: "Search for songs, artists, albums, playlists...",
              })}
              data-testid="music-search-input"
            />
          </label>
          <div className="fm27-top-actions">
            <button type="button" className="fm27-btn-green" onClick={onUpload} data-testid="music-upload-cta">
              <Upload size={15} />
              {t("music.addTrack", { defaultValue: "Upload Music" })}
            </button>
            <button type="button" className="fm27-icon-btn" onClick={() => setLocation("/")} aria-label="Market">
              <Home size={16} />
            </button>
            {user?.profile_image_url || user?.avatar_url ? (
              <img className="fm27-avatar" src={user.profile_image_url || user.avatar_url} alt="" />
            ) : (
              <div className="fm27-avatar grid place-items-center"><User size={16} className="text-white/50" /></div>
            )}
          </div>
        </header>

        <div className="fm27-body">
          <aside className="fm27-sidebar">
            <p className="fm27-nav-label">{t("music.browse", { defaultValue: "Browse" })}</p>
            {mainNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`fm27-nav-item ${nav === item.id ? "is-active" : ""}`}
                  onClick={() => setNav(item.id)}
                >
                  <Icon size={18} />
                  <span className="fm27-nav-text">{item.label}</span>
                </button>
              );
            })}
            <p className="fm27-nav-label">{t("music.library", { defaultValue: "My Library" })}</p>
            {libNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`fm27-nav-item ${nav === item.id ? "is-active" : ""}`}
                  onClick={() => setNav(item.id)}
                >
                  <Icon size={18} />
                  <span className="fm27-nav-text">{item.label}</span>
                </button>
              );
            })}
            <div className="fm27-promo">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <Upload size={16} className="text-[#1ED760]" />
                {t("music.uploadFirstSong", { defaultValue: "Share your music" })}
              </div>
              <p>{t("music.uploadPromo", { defaultValue: "Upload tracks and reach listeners on Flexa Music — free launch." })}</p>
              <button type="button" className="fm27-btn-green w-full justify-center" onClick={onUpload}>
                {t("music.addTrack", { defaultValue: "Upload Music" })}
              </button>
            </div>
          </aside>

          <main className="fm27-main">{mainContent()}</main>

          {!railHidden && (
            <aside className="fm27-right" data-testid="music-up-next-rail">
              <div className="fm27-right-tabs">
                {(
                  [
                    ["queue", t("music.queue", { defaultValue: "Up Next" })],
                    ["lyrics", t("music.lyricsTab", { defaultValue: "Lyrics" })],
                    ["similar", t("music.similar", { defaultValue: "Similar" })],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`fm27-right-tab ${railTab === id ? "is-active" : ""}`}
                    onClick={() => setRailTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="fm27-right-body">
                {railTab === "queue" && (
                  <>
                    <div className="fm27-queue-meta">
                      <span>
                        {t("music.playingFrom", { defaultValue: "Playing From" })}:{" "}
                        <strong className="text-white/80">{store.plTitle || t("music.queue")}</strong>
                      </span>
                      <button
                        type="button"
                        aria-label={t("music.shuffle")}
                        onClick={() => musicToggleShuffle()}
                        style={{ background: "transparent", border: 0, color: store.shuffle ? "#1ED760" : "rgba(255,255,255,0.55)" }}
                      >
                        <Clock3 size={14} />
                      </button>
                    </div>
                    {queue.map((tr, i) => {
                      const active = store.track?.id === tr.id;
                      return (
                        <button
                          key={`q-${tr.id}-${i}`}
                          type="button"
                          className={`fm27-queue-row ${active ? "is-active" : ""}`}
                          onClick={() => onPlay(tr as MusicHomeTrack, queue as MusicHomeTrack[], i)}
                        >
                          {tr.cover_url ? <img src={tr.cover_url} alt="" /> : <div style={{ width: 40, height: 40, borderRadius: 8, background: "#222" }} />}
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">{tr.title}</div>
                            <div className="text-xs text-white/45 truncate">{tr.artist}</div>
                          </div>
                          {active && store.playing ? (
                            <span className="fm27-eq" aria-hidden><span /><span /><span /></span>
                          ) : (
                            <span className="text-[11px] text-white/40">{fmtDur(tr.duration_seconds)}</span>
                          )}
                        </button>
                      );
                    })}
                    {!queue.length && <div className="fm27-empty">{t("music.noTracksYet")}</div>}
                  </>
                )}
                {railTab === "lyrics" && (
                  <div className="text-sm leading-relaxed text-white/70 whitespace-pre-wrap">
                    {store.track?.lyrics || t("music.noLyrics", { defaultValue: "No lyrics for this track" })}
                  </div>
                )}
                {railTab === "similar" && (
                  renderTrackList(similar, t("music.noTracksYet", { defaultValue: "No similar tracks" }))
                )}
              </div>
            </aside>
          )}
        </div>

        <MusicDockPlayer
          liked={liked}
          onToggleLike={onToggleLike}
          onToggleRail={() => setRailHidden((h) => !h)}
          onExpand={onExpandPlayer}
        />
      </div>
    </div>
  );
}
