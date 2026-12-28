import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MusicShell } from "@/components/music/MusicShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  absoluteMusicUrl,
  createMyPlaylist,
  fetchMyPlaylists,
  fetchPlaylists,
  fetchPlaylist,
  type MusicPlaylist,
} from "@/lib/musicApi";
import { setQueue } from "@/lib/musicPlayer";
import { musicTheme } from "@/lib/musicTheme";

export default function MusicPlaylistsScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const { t } = useLanguage();
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setNote(null);
    try {
      const curated = await fetchPlaylists({ token });
      const mine = token ? await fetchMyPlaylists({ token }).catch(() => []) : [];
      const byId = new Map<number, MusicPlaylist>();
      for (const p of [...mine, ...curated]) byId.set(p.id, p);
      const list = Array.from(byId.values());
      setPlaylists(list);
      if (!list.length) setNote(t("music_playlistsEmpty"));
    } catch (e) {
      setPlaylists([]);
      setNote(e instanceof Error ? e.message : t("music_playlistsLoadError"));
    } finally {
      setLoading(false);
    }
  }, [t, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const playList = async (item: MusicPlaylist) => {
    const { tracks } = await fetchPlaylist(item.id, { token });
    if (tracks.length) {
      await setQueue(tracks, 0);
      router.push("/music/now-playing");
    } else {
      router.push(`/music/playlist/${item.id}`);
    }
  };

  const onCreate = async () => {
    if (!token) {
      Alert.alert(t("music_signIn"), t("music_playlistSignIn"));
      return;
    }
    const title = newTitle.trim();
    if (!title) return;
    setCreating(true);
    try {
      await createMyPlaylist({ title, is_public: false }, { token });
      setNewTitle("");
      await load();
    } catch (e) {
      Alert.alert(
        t("music_chipPlaylists"),
        e instanceof Error ? e.message : t("music_playlistCreateFailed"),
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <MusicShell showNav>
      <View style={styles.createRow}>
        <TextInput
          value={newTitle}
          onChangeText={setNewTitle}
          placeholder={t("music_playlistNamePlaceholder")}
          placeholderTextColor={musicTheme.muted}
          style={styles.input}
          testID="music-playlist-create-input"
        />
        <Pressable
          style={[styles.createBtn, (!newTitle.trim() || creating) && { opacity: 0.5 }]}
          disabled={!newTitle.trim() || creating}
          onPress={() => void onCreate()}
          testID="music-playlist-create-btn"
        >
          {creating ? (
            <ActivityIndicator color={musicTheme.white} />
          ) : (
            <Text style={styles.createText}>{t("music_playlistCreate")}</Text>
          )}
        </Pressable>
      </View>
      {loading ? (
        <ActivityIndicator color={musicTheme.orange} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={playlists}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.note}>{note ?? t("music_playlistsEmpty")}</Text>
          }
          renderItem={({ item }) => {
            const cover = absoluteMusicUrl(item.cover_url);
            const count = item.track_count ?? 0;
            const countLabel =
              count === 1
                ? t("music_playlistTrackOne")
                : t("music_playlistTracks").replace("{count}", String(count));
            const badge = item.is_public
              ? ` · ${t("music_playlistPublic")}`
              : item.is_featured
                ? ` · ${t("music_playlistFeatured")}`
                : "";
            return (
              <Pressable testID="auto-playlists-f3a11344"
                style={styles.row}
                onPress={() => router.push(`/music/playlist/${item.id}`)}
              >
                {cover ? (
                  <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" />
                ) : (
                  <View style={[styles.cover, styles.coverFb]}>
                    <Feather name="list" size={22} color={musicTheme.muted} />
                  </View>
                )}
                <View style={styles.meta}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.count}>
                    {countLabel}
                    {badge}
                  </Text>
                </View>
                <Pressable testID="auto-playlists-823cf378" style={styles.playBtn} onPress={() => void playList(item)}>
                  <Feather name="play" size={16} color={musicTheme.white} />
                  <Text style={styles.playText}>{t("music_play")}</Text>
                </Pressable>
              </Pressable>
            );
          }}
        />
      )}
    </MusicShell>
  );
}

const styles = StyleSheet.create({
  createRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  input: {
    flex: 1,
    backgroundColor: musicTheme.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: musicTheme.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: musicTheme.line,
  },
  createBtn: {
    backgroundColor: musicTheme.orange,
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  createText: { color: musicTheme.white, fontWeight: "800" },
  list: { paddingHorizontal: 16, paddingBottom: 120 },
  note: { color: musicTheme.muted, textAlign: "center", marginTop: 40, paddingHorizontal: 24 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: musicTheme.line,
  },
  cover: { width: 56, height: 56, borderRadius: 10, backgroundColor: musicTheme.surface },
  coverFb: { alignItems: "center", justifyContent: "center" },
  meta: { flex: 1, minWidth: 0 },
  title: { color: musicTheme.white, fontWeight: "800", fontSize: 16 },
  count: { color: musicTheme.muted, fontSize: 12, marginTop: 2 },
  playBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: musicTheme.orange,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  playText: { color: musicTheme.white, fontWeight: "800", fontSize: 12 },
});