import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Audio } from "expo-av";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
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
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchArtistPlan,
  proxyUploadUrl,
  registerMusicTrack,
  requestMusicUploadSignature,
} from "@/lib/musicApi";
import { musicTheme } from "@/lib/musicTheme";

/** Probe local audio duration (seconds) so register can persist duration_seconds. */
async function probeAudioDurationSeconds(uri: string): Promise<number | null> {
  try {
    const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: false });
    try {
      const st = await sound.getStatusAsync();
      if (st.isLoaded && typeof st.durationMillis === "number" && st.durationMillis > 0) {
        return Math.max(1, Math.round(st.durationMillis / 1000));
      }
    } finally {
      await sound.unloadAsync().catch(() => undefined);
    }
  } catch {
    /* non-fatal — register without duration */
  }
  return null;
}

const DRAFT_KEY = "flexa_music_upload_draft";

function extractKeyFromProxyUrl(proxyUrl: string): string {
  try {
    const u = new URL(proxyUrl, "https://flexamarket.com");
    const fromQuery = u.searchParams.get("key");
    if (fromQuery) return fromQuery;
    const parts = u.pathname.split("/");
    return decodeURIComponent(parts[parts.length - 1] || "");
  } catch {
    return "";
  }
}

async function putFile(
  uri: string,
  uploadUrl: string,
  contentType: string,
  token: string,
  signal?: AbortSignal,
) {
  const fileRes = await fetch(uri, { signal });
  const blob = await fileRes.blob();
  const absolute = proxyUploadUrl(uploadUrl);
  const res = await fetch(absolute, {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
      Authorization: `Bearer ${token}`,
    },
    body: blob,
    signal,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Upload failed (${res.status})`);
  }
  const data = await res.json().catch(() => ({}));
  const url = data.url as string | undefined;
  if (!url) throw new Error("Upload succeeded but no storage key returned");
  const key = extractKeyFromProxyUrl(url);
  if (!key) throw new Error("Could not read storage key from upload response");
  return key;
}

export default function MusicUploadScreen() {
  const router = useRouter();
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState(user?.name ?? "");
  const [album, setAlbum] = useState("");
  const [genre, setGenre] = useState("");
  const [audio, setAudio] = useState<{
    uri: string;
    name?: string | null;
    mimeType?: string;
    size?: number;
  } | null>(null);
  const [cover, setCover] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  /** Uploader must attest ownership/license before publish (Apple Music / UGC rights). */
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [agreementSigned, setAgreementSigned] = useState<boolean | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** Idempotency: block double-submit while in flight / after success. */
  const submitLock = useRef(false);

  useEffect(() => {
    if (!token) {
      setAgreementSigned(null);
      return;
    }
    let cancelled = false;
    fetchArtistPlan({ token })
      .then((plan) => {
        if (cancelled) return;
        setAgreementSigned(plan.licensingAgreement?.signed !== false);
      })
      .catch(() => {
        if (!cancelled) setAgreementSigned(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    AsyncStorage.getItem(DRAFT_KEY).then((raw) => {
      if (!raw) return;
      try {
        const d = JSON.parse(raw);
        if (d.title) setTitle(d.title);
        if (d.artist) setArtist(d.artist);
        if (d.album) setAlbum(d.album);
        if (d.genre) setGenre(d.genre);
      } catch {
        /* */
      }
    });
  }, []);

  useEffect(() => {
    const draft = { title, artist, album, genre };
    AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft)).catch(() => {});
  }, [title, artist, album, genre]);

  const pickAudio = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsMultipleSelection: false,
    });
    if (!res.canceled && res.assets[0]) {
      const a = res.assets[0];
      setAudio({
        uri: a.uri,
        name: a.fileName,
        mimeType: a.mimeType,
        size: a.fileSize,
      });
    }
  };

  const pickCover = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
    });
    if (!res.canceled && res.assets[0]) setCover(res.assets[0]);
  };

  const cancelUpload = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    submitLock.current = false;
    setBusy(false);
    setProgress(0);
    setError(t("music_uploadCancelled") || "Upload cancelled");
  };

  const upload = async () => {
    if (!token) {
      router.push("/auth/login");
      return;
    }
    if (!audio || !title.trim() || !artist.trim()) {
      setError(t("music_uploadRequired"));
      return;
    }
    if (!rightsConfirmed) {
      setError(
        t("music_rightsRequired") ||
          "Confirm you own or have license to distribute this audio before uploading.",
      );
      return;
    }
    if (agreementSigned === false) {
      router.push("/music/licensing-agreement");
      setError(
        t("music_agreementRequired") ||
          "Sign the Flexa Music artist licensing agreement before uploading.",
      );
      return;
    }
    if (submitLock.current || busy) return;
    submitLock.current = true;
    const ac = new AbortController();
    abortRef.current = ac;
    setBusy(true);
    setError(null);
    setProgress(0.1);
    try {
      const audioType = audio.mimeType || "audio/mpeg";
      if (!audioType.startsWith("audio/") && !audioType.includes("mpeg") && !audioType.includes("mp3")) {
        // Allow common picker MIME quirks but reject clear non-audio images-only picks.
        if (audioType.startsWith("image/")) {
          throw new Error(t("music_uploadBadAudio"));
        }
      }
      const blobRes = await fetch(audio.uri, { signal: ac.signal });
      const blob = await blobRes.blob();
      const audioBytes = audio.size ?? blob.size;
      if (!audioBytes) throw new Error(t("music_uploadBadAudio"));
      setProgress(0.25);
      const sig = await requestMusicUploadSignature(
        {
          audio: {
            size: audioBytes,
            contentType: audioType.startsWith("audio/") ? audioType : "audio/mpeg",
            name: audio.name ?? undefined,
          },
          cover: cover
            ? {
                size: cover.fileSize ?? 0,
                contentType: cover.mimeType || "image/jpeg",
                name: cover.fileName ?? undefined,
              }
            : null,
        },
        { token, signal: ac.signal },
      );
      setProgress(0.45);
      const storageKey = await putFile(
        audio.uri,
        sig.audio.uploadUrl,
        audioType.startsWith("audio/") ? audioType : "audio/mpeg",
        token,
        ac.signal,
      );
      setProgress(0.7);
      let coverStorageKey: string | undefined;
      if (cover && sig.cover) {
        coverStorageKey = await putFile(
          cover.uri,
          sig.cover.uploadUrl,
          cover.mimeType || "image/jpeg",
          token,
          ac.signal,
        );
      }
      setProgress(0.85);
      const durationSeconds = await probeAudioDurationSeconds(audio.uri);
      setProgress(0.9);
      await registerMusicTrack(
        {
          title: title.trim(),
          artist: artist.trim(),
          album: album.trim() || undefined,
          genre: genre.trim() || undefined,
          type: "free",
          storageKey,
          coverStorageKey,
          duration_seconds: durationSeconds ?? undefined,
          clientRequestId: `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          rightsAttested: true,
          rightsAttestationText:
            "Uploader attested ownership or licensed distribution rights in the Flexa Music upload form.",
        },
        { token, signal: ac.signal },
      );
      setProgress(1);
      await AsyncStorage.removeItem(DRAFT_KEY);
      setDone(true);
    } catch (e) {
      if (ac.signal.aborted || (e instanceof Error && e.name === "AbortError")) {
        setError(t("music_uploadCancelled") || "Upload cancelled");
      } else {
        const msg = e instanceof Error ? e.message : t("music_uploadFailed");
        if (String(msg).includes("ARTIST_AGREEMENT_REQUIRED")) {
          router.push("/music/licensing-agreement");
        }
        setError(msg);
        submitLock.current = false;
      }
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      setBusy(false);
    }
  };

  return (
    <MusicShell showNav>
      <ScrollView contentContainerStyle={styles.scroll}>
        {done ? (
          <View style={styles.success}>
            <Feather name="check-circle" size={40} color={musicTheme.orange} />
            <Text style={styles.successText}>
              {t("music_uploadSuccess") || "Submitted for review"}
            </Text>
            <Text style={[styles.successText, { color: musicTheme.muted, fontSize: 13 }]}>
              {t("music_uploadPendingNote")}
            </Text>
            <Pressable testID="auto-upload-544756fc" style={styles.btn} onPress={() => router.replace("/(tabs)/music")}>
              <Text style={styles.btnText}>{t("music_browse")}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Pressable testID="auto-upload-8926dd1d" style={styles.coverPick} onPress={() => void pickCover()}>
              {cover ? (
                <Image source={{ uri: cover.uri }} style={styles.coverImg} contentFit="cover" />
              ) : (
                <View style={styles.coverEmpty}>
                  <Feather name="plus" size={28} color={musicTheme.emerald} />
                  <Text style={styles.coverHint}>{t("music_addPhoto")}</Text>
                </View>
              )}
            </Pressable>

            <Pressable testID="auto-upload-bb81e0d6" style={styles.pick} onPress={() => void pickAudio()}>
              <Feather name="music" size={22} color={musicTheme.orange} />
              <Text style={styles.pickText}>
                {audio ? audio.name || t("music_audioSelected") : t("music_chooseAudio")}
              </Text>
            </Pressable>

            <Text style={styles.label}>{t("music_fieldTitle")}</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholderTextColor={musicTheme.muted}
              placeholder={t("music_fieldTitle")}
            />
            <Text style={styles.label}>{t("music_fieldArtist")}</Text>
            <TextInput
              style={styles.input}
              value={artist}
              onChangeText={setArtist}
              placeholderTextColor={musicTheme.muted}
              placeholder={t("music_fieldArtist")}
            />
            <Text style={styles.label}>{t("music_fieldAlbum")}</Text>
            <TextInput
              style={styles.input}
              value={album}
              onChangeText={setAlbum}
              placeholderTextColor={musicTheme.muted}
              placeholder={t("music_fieldAlbum")}
            />
            <Text style={styles.label}>{t("music_fieldGenre")}</Text>
            <TextInput
              style={styles.input}
              value={genre}
              onChangeText={setGenre}
              placeholderTextColor={musicTheme.muted}
              placeholder={t("music_fieldGenre")}
            />

            {agreementSigned === false ? (
              <Pressable
                testID="music-upload-sign-agreement"
                style={styles.agreementBanner}
                onPress={() => router.push("/music/licensing-agreement")}
              >
                <Feather name="file-text" size={18} color={musicTheme.orange} />
                <Text style={styles.agreementText}>
                  {t("music_agreementRequired") ||
                    "Sign the artist licensing agreement (v1.0) before uploading."}
                </Text>
                <Feather name="chevron-right" size={18} color={musicTheme.muted} />
              </Pressable>
            ) : null}

            <Pressable
              testID="music-upload-rights"
              style={styles.rightsRow}
              onPress={() => setRightsConfirmed((v) => !v)}
              disabled={busy}
            >
              <View style={[styles.check, rightsConfirmed && styles.checkOn]}>
                {rightsConfirmed ? <Feather name="check" size={14} color={musicTheme.white} /> : null}
              </View>
              <Text style={styles.rightsText}>
                {t("music_rightsAttest") ||
                  "I confirm I own this recording or have a license to distribute it on Flexa Music, and I accept liability for copyright claims."}
              </Text>
            </Pressable>

            {busy ? (
              <View style={styles.progressWrap}>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
                </View>
                <Text style={styles.progressLabel}>{Math.round(progress * 100)}%</Text>
              </View>
            ) : null}

            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              testID="auto-upload-a1f40d99"
              style={[
                styles.btn,
                (!rightsConfirmed || busy || agreementSigned === false) && { opacity: 0.55 },
              ]}
              onPress={() => void upload()}
              disabled={busy || !rightsConfirmed || agreementSigned === false}
            >
              {busy ? (
                <ActivityIndicator color={musicTheme.white} />
              ) : (
                <Text style={styles.btnText}>{error ? t("music_retry") : t("music_upload")}</Text>
              )}
            </Pressable>
            {busy ? (
              <Pressable testID="auto-upload-cancel" style={styles.cancelBtn} onPress={cancelUpload}>
                <Text style={styles.cancelText}>{t("music_cancel") || "Cancel upload"}</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </MusicShell>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingBottom: 140, gap: 8 },
  coverPick: {
    alignSelf: "center",
    width: 140,
    height: 140,
    borderRadius: 16,
    overflow: "hidden",
    marginTop: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: musicTheme.border,
    backgroundColor: musicTheme.card,
  },
  coverImg: { width: "100%", height: "100%" },
  coverEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6 },
  coverHint: { color: musicTheme.muted, fontWeight: "700", fontSize: 12 },
  label: { color: musicTheme.muted, fontSize: 12, fontWeight: "700", marginTop: 8 },
  input: {
    backgroundColor: musicTheme.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: musicTheme.border,
    color: musicTheme.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  pick: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: musicTheme.secondary,
    borderRadius: 12,
    padding: 14,
    marginTop: 4,
    borderWidth: 1,
    borderColor: musicTheme.border,
  },
  pickText: { color: musicTheme.text, fontWeight: "700", flex: 1 },
  progressWrap: { marginTop: 12, gap: 6 },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: musicTheme.border,
    overflow: "hidden",
  },
  progressFill: { height: 6, backgroundColor: musicTheme.orange },
  progressLabel: { color: musicTheme.muted, fontSize: 12, fontWeight: "700" },
  btn: {
    marginTop: 20,
    backgroundColor: musicTheme.orange,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: musicTheme.white, fontWeight: "800", fontSize: 16 },
  cancelBtn: {
    marginTop: 10,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: musicTheme.border,
  },
  cancelText: { color: musicTheme.muted, fontWeight: "700", fontSize: 14 },
  error: { color: musicTheme.danger, marginTop: 8 },
  agreementBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: musicTheme.orange,
    backgroundColor: "rgba(255,107,0,0.08)",
  },
  agreementText: {
    flex: 1,
    color: musicTheme.text,
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 17,
  },
  rightsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: musicTheme.border,
    backgroundColor: musicTheme.card,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: musicTheme.muted,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  checkOn: {
    backgroundColor: musicTheme.orange,
    borderColor: musicTheme.orange,
  },
  rightsText: { flex: 1, color: musicTheme.muted, fontSize: 12, lineHeight: 18, fontWeight: "600" },
  success: { alignItems: "center", gap: 12, marginTop: 40 },
  successText: { color: musicTheme.text, fontWeight: "700", textAlign: "center" },
});
