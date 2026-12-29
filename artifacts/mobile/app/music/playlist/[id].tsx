import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { TrackListRow } from "@/components/music/TrackRow";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  absoluteMusicUrl,
  fetchPlaylist,
  removeTrackFromMyPlaylist,
  reorderMyPlaylistTracks,
  updateMyPlaylist,
  type MusicPlaylist,
  type MusicTrack,
} from "@/lib/musicApi";
import { blockUser, reportContent } from "@/lib/engagementApi";
import { setQueue } from "@/lib/musicPlayer";
import { musicTheme } from "@/lib/musicTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function PlaylistDetailScreen() {
  const tr = useScreenText();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const [playlist, setPlaylist] = useState<MusicPlaylist | null>(null);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const isOwner = useMemo(() => {
    if (!user?.id || !playlist?.created_by) return false;
    return Number(playlist.created_by) === Number(user.id);
  }, [playlist?.created_by, user?.id]);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await fetchPlaylist(id, { token });
      setPlaylist(data.playlist);
      setTracks(data.tracks);
    } catch {
      setPlaylist({ id: Number(id), title: t("music_playlistFallback"), track_count: 0 });
      setTracks([]);
    } finally {
      setLoading(false);
    }
  }, [id, t, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const cover = absoluteMusicUrl(playlist?.cover_url);

  const playAll = async () => {
    if (!tracks.length) return;
    await setQueue(tracks, 0);
    router.push("/music/now-playing");
  };

  const onRemove = (trackId: number) => {
    if (!token || !id || !isOwner) return;
    Alert.alert(
      t("music_removeTrack") || "Remove track",
      t("music_removeTrackConfirm") || "Remove this track from the playlist?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("common_remove") || "Remove",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setSaving(true);
              try {
                await removeTrackFromMyPlaylist(id, trackId, { token });
                setTracks((prev) => prev.filter((x) => x.id !== trackId));
              } catch (e) {
                Alert.alert(
                  t("music_chipPlaylists"),
                  e instanceof Error ? e.message : t("music_playlistUpdateFailed"),
                );
              } finally {
                setSaving(false);
              }
            })();
          },
        },
      ],
    );
  };

  const moveTrack = async (index: number, dir: -1 | 1) => {
    if (!token || !id || !isOwner) return;
    const next = index + dir;
    if (next < 0 || next >= tracks.length) return;
    const ordered = [...tracks];
    const [row] = ordered.splice(index, 1);
    ordered.splice(next, 0, row);
    setTracks(ordered);
    setSaving(true);
    try {
      await reorderMyPlaylistTracks(
        id,
        ordered.map((x) => x.id),
        { token },
      );
    } catch (e) {
      Alert.alert(
        t("music_chipPlaylists"),
        e instanceof Error ? e.message : t("music_playlistReorderFailed"),
      );
      void load();
    } finally {
      setSaving(false);
    }
  };

  const togglePublic = async (value: boolean) => {
    if (!token || !id || !isOwner) return;
    setSaving(true);
    try {
      const updated = await updateMyPlaylist(id, { is_public: value }, { token });
      setPlaylist(updated);
    } catch (e) {
      Alert.alert(
        t("music_chipPlaylists"),
        e instanceof Error ? e.message : t("music_playlistUpdateFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <Pressable testID="auto-id-43bf5278" style={styles.back} onPress={() => router.back()}>
        <Feather name="chevron-left" size={24} color={musicTheme.white} />
      </Pressable>
      {loading ? (
        <ActivityIndicator color={musicTheme.orange} style={{ marginTop: 80 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View accessibilityRole="header">
            {cover ? (
              <Image source={{ uri: cover }} style={styles.hero} contentFit="cover" />
            ) : (
              <View style={[styles.hero, styles.heroFb]}>
                <Feather name="disc" size={48} color={musicTheme.orange} />
              </View>
            )}
            <Text style={styles.title}>{playlist?.title ?? t("music_playlistFallback")}</Text>
            {playlist?.description ? (
              <Text style={styles.desc}>{playlist.description}</Text>
            ) : null}
          </View>

          {isOwner ? (
            <View style={styles.ownerRow} testID="playlist-owner-controls">
              <Text style={styles.ownerLabel}>{t("music_playlistPublic") || "Public playlist"}</Text>
              <Switch
                value={!!playlist?.is_public}
                onValueChange={(v) => void togglePublic(v)}
                disabled={saving}
                trackColor={{ false: musicTheme.border, true: musicTheme.emerald }}
              />
            </View>
          ) : null}

          {token && playlist?.created_by && !isOwner ? (
            <View style={styles.safetyRow} testID="playlist-ugc-safety">
              <Pressable
                testID="music-playlist-report"
                style={styles.safetyBtn}
                onPress={() =>
                  Alert.alert(
                    t("music_reportPlaylist") || "Report playlist",
                    t("music_reportPlaylistBody") || "Report this playlist as inappropriate?",
                    [
                      { text: t("common_cancel") || "Cancel", style: "cancel" },
                      {
                        text: t("music_report") || "Report",
                        style: "destructive",
                        onPress: () =>
                          void reportContent(
                            {
                              targetType: "music_playlist",
                              targetId: Number(playlist.id),
                              reason: "Inappropriate music playlist",
                            },
                            token,
                          )
                            .then(() =>
                              Alert.alert(
                                t("music_report") || "Reported",
                                t("music_reportThanks") || "Thanks — moderators will review.",
                              ),
                            )
                            .catch((e: unknown) =>
                              Alert.alert(
                                t("music_report") || "Report failed",
                                e instanceof Error ? e.message : tr("Try again"),
                              ),
                            ),
                      },
                    ],
                  )
                }
              >
                <Feather name="flag" size={16} color={musicTheme.danger} />
                <Text style={styles.safetyText}>{t("music_report") || "Report"}</Text>
              </Pressable>
              <Pressable
                testID="music-playlist-block"
                style={styles.safetyBtn}
                onPress={() =>
                  Alert.alert(
                    t("music_block") || "Block",
                    t("music_blockPlaylistOwnerBody") ||
                      "You will no longer see this user’s playlists or messages. Continue?",
                    [
                      { text: t("common_cancel") || "Cancel", style: "cancel" },
                      {
                        text: t("music_block") || "Block",
                        style: "destructive",
                        onPress: () =>
                          void blockUser(Number(playlist.created_by), token)
                            .then(() =>
                              Alert.alert(
                                t("music_blockedTitle") || "Blocked",
                                t("music_blockedBody") || "User blocked.",
                              ),
                            )
                            .catch((e: unknown) =>
                              Alert.alert(
                                t("music_blockFailed") || "Block failed",
                                e instanceof Error ? e.message : tr("Try again"),
                              ),
                            ),
                      },
                    ],
                  )
                }
              >
                <Feather name="slash" size={16} color={musicTheme.danger} />
                <Text style={styles.safetyText}>{t("music_block") || "Block"}</Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable testID="auto-id-3767383c" style={styles.playBtn} onPress={() => void playAll()}>
            <Feather name="play" size={18} color={musicTheme.white} />
            <Text style={styles.playText}>{t("music_playQueue") || "Play queue"}</Text>
          </Pressable>

          {tracks.length ? (
            tracks.map((tr, index) => (
              <View key={`${tr.id}-${index}`} style={styles.trackWrap}>
                <View style={{ flex: 1 }}>
                  <TrackListRow
                    track={tr}
                    onPress={async () => {
                      await setQueue(tracks, index);
                      router.push("/music/now-playing");
                    }}
                  />
                </View>
                {isOwner ? (
                  <View style={styles.editCol}>
                    <Pressable
                      hitSlop={8}
                      disabled={saving || index === 0}
                      onPress={() => void moveTrack(index, -1)}
                      testID={`playlist-move-up-${tr.id}`}
                    >
                      <Feather name="chevron-up" size={18} color={index === 0 ? musicTheme.muted : musicTheme.white} />
                    </Pressable>
                    <Pressable
                      hitSlop={8}
                      disabled={saving || index === tracks.length - 1}
                      onPress={() => void moveTrack(index, 1)}
                      testID={`playlist-move-down-${tr.id}`}
                    >
                      <Feather
                        name="chevron-down"
                        size={18}
                        color={index === tracks.length - 1 ? musicTheme.muted : musicTheme.white}
                      />
                    </Pressable>
                    <Pressable
                      hitSlop={8}
                      disabled={saving}
                      onPress={() => onRemove(tr.id)}
                      testID={`playlist-remove-${tr.id}`}
                    >
                      <Feather name="trash-2" size={16} color={musicTheme.danger} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))
          ) : (
            <Text style={styles.empty}>{t("music_playlistEmpty") || "This playlist has no tracks yet."}</Text>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: musicTheme.charcoal, paddingTop: 48 },
  back: { position: "absolute", top: 52, left: 12, zIndex: 2 },
  scroll: { paddingHorizontal: 16, paddingBottom: 120 },
  hero: { width: "100%", aspectRatio: 1, maxHeight: 280, borderRadius: 16, marginBottom: 16 },
  heroFb: { backgroundColor: musicTheme.forest, alignItems: "center", justifyContent: "center" },
  title: { color: musicTheme.white, fontSize: 26, fontWeight: "800" },
  desc: { color: musicTheme.muted, marginTop: 8, lineHeight: 20 },
  ownerRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: musicTheme.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ownerLabel: { color: musicTheme.white, fontWeight: "700", fontSize: 13 },
  safetyRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 10,
  },
  safetyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: musicTheme.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  safetyText: { color: musicTheme.danger, fontWeight: "700", fontSize: 13 },
  playBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
    backgroundColor: musicTheme.orange,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    marginVertical: 16,
  },
  playText: { color: musicTheme.white, fontWeight: "800" },
  trackWrap: { flexDirection: "row", alignItems: "center", gap: 4 },
  editCol: { gap: 6, paddingLeft: 4, alignItems: "center" },
  empty: { color: musicTheme.muted, marginTop: 12 },
});
