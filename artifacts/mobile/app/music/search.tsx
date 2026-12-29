import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MusicShell } from "@/components/music/MusicShell";
import { TrackListRow } from "@/components/music/TrackRow";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchMusicCatalog, type MusicTrack } from "@/lib/musicApi";
import { playTrack } from "@/lib/musicPlayer";
import { musicTheme } from "@/lib/musicTheme";
import { useScreenText } from "@/hooks/useScreenText";

const RECENT_SEARCH_KEY = "flexa_music_recent_searches";

export default function MusicSearchScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { token } = useAuth();
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_SEARCH_KEY).then((raw) => {
      if (raw) setRecent(JSON.parse(raw));
    });
  }, []);

  const genres = useMemo(() => {
    const g = new Set<string>();
    for (const t of tracks) if (t.genre) g.add(t.genre);
    return [...g].sort();
  }, [tracks]);

  const runSearch = useCallback(async () => {
    const q = query.trim();
    if (!q && !genre) return;
    setLoading(true);
    setSearchError(null);
    try {
      const list = await fetchMusicCatalog(
        { search: q || undefined, genre: genre ?? undefined, limit: 60 },
        { token },
      );
      setTracks(list);
      if (q) {
        const next = [q, ...recent.filter((x) => x !== q)].slice(0, 8);
        setRecent(next);
        await AsyncStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
      }
    } catch {
      setTracks([]);
      setSearchError(t("music_loadError"));
    } finally {
      setLoading(false);
    }
  }, [genre, query, recent, t, token]);

  const grouped = useMemo(() => {
    const map = new Map<string, MusicTrack[]>();
    const source = genre ? tracks.filter((track) => track.genre === genre) : tracks;
    for (const track of source) {
      const key = track.genre?.trim() || t("music_genreOther");
      const arr = map.get(key) ?? [];
      arr.push(track);
      map.set(key, arr);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [genre, t, tracks]);

  const play = async (track: MusicTrack) => {
    await playTrack(track, tracks);
    router.push("/music/now-playing");
  };

  return (
    <MusicShell showNav showSearch={false}>
      <View style={styles.searchRow}>
        <Feather name="search" size={18} color={musicTheme.muted} />
        <TextInput
          style={styles.input}
          placeholder={t("music_searchPlaceholder")}
          placeholderTextColor={musicTheme.muted}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => void runSearch()}
          returnKeyType="search"
          autoCorrect={false}
        />
        {query.length > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="auto-search-c29ff6e5" onPress={() => setQuery("")} hitSlop={8}>
            <Feather name="x" size={18} color={musicTheme.muted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters}>
        <Pressable testID="auto-search-d4de5e1c"
          style={[styles.chip, !genre && styles.chipOn]}
          onPress={() => setGenre(null)}
        >
          <Text style={[styles.chipText, !genre && styles.chipTextOn]}>{t("music_searchAll")}</Text>
        </Pressable>
        {genres.map((g) => (
          <Pressable testID="auto-search-e5c1343c"
            key={g}
            style={[styles.chip, genre === g && styles.chipOn]}
            onPress={() => setGenre(g)}
          >
            <Text style={[styles.chipText, genre === g && styles.chipTextOn]}>{g}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <Pressable testID="auto-search-97bf6ff4" style={styles.goBtn} onPress={() => void runSearch()}>
        <Text style={styles.goBtnText}>{t("music_search")}</Text>
      </Pressable>

      {loading ? (
        <ActivityIndicator color={musicTheme.orange} style={{ marginTop: 24 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.results}>
          {searchError ? <Text style={styles.hint}>{searchError}</Text> : null}
          {recent.length > 0 && tracks.length === 0 && !searchError ? (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>{t("music_recentSearches")}</Text>
              {recent.map((r) => (
                <Pressable testID="auto-search-a34d5f7e"
                  key={r}
                  style={styles.recentRow}
                  onPress={() => {
                    setQuery(r);
                    setTimeout(() => void runSearch(), 0);
                  }}
                >
                  <Feather name="clock" size={14} color={musicTheme.muted} />
                  <Text style={styles.recentText}>{r}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {grouped.map(([label, list]) => (
            <View key={label} style={styles.block}>
              <Text style={styles.blockTitle}>{label}</Text>
              {list.map((track) => (
                <TrackListRow key={track.id} track={track} onPress={() => void play(track)} />
              ))}
            </View>
          ))}
          {tracks.length === 0 && !loading && !searchError ? (
            <Text style={styles.hint}>{t("music_searchHint")}</Text>
          ) : null}
        </ScrollView>
      )}
    </MusicShell>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 16,
    marginTop: 8,
    backgroundColor: musicTheme.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: musicTheme.line,
  },
  input: { flex: 1, color: musicTheme.white, fontSize: 16 },
  filters: { paddingHorizontal: 16, marginTop: 10, maxHeight: 44 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: musicTheme.line,
    marginRight: 8,
  },
  chipOn: { backgroundColor: musicTheme.forest, borderColor: musicTheme.orange },
  chipText: { color: musicTheme.muted, fontWeight: "700", fontSize: 12 },
  chipTextOn: { color: musicTheme.orange },
  goBtn: {
    marginHorizontal: 16,
    marginTop: 10,
    backgroundColor: musicTheme.orange,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  goBtnText: { color: musicTheme.white, fontWeight: "800" },
  results: { paddingHorizontal: 16, paddingBottom: 120, paddingTop: 16 },
  block: { marginBottom: 20 },
  blockTitle: { color: musicTheme.white, fontWeight: "800", fontSize: 16, marginBottom: 8 },
  recentRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  recentText: { color: musicTheme.muted },
  hint: { color: musicTheme.muted, textAlign: "center", marginTop: 32 },
});